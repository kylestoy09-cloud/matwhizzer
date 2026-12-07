// The About page's Mat Whizzer tab text (Kyle 2026-12-07): GET → { body }, PUT { body } saves it and refreshes the About
// pages. Markdown. Admins only. Table: site_content (docs/migrations/20261207_site_content.sql).
import { NextRequest, NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { isAdminUser } from '@/lib/auth/isAdminUser'

export const dynamic = 'force-dynamic'
const KEY = 'about_matwhizzer'

async function admin() {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  return user && (await isAdminUser(user.id)) ? user : null
}

export async function GET() {
  if (!(await admin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { data, error } = await createSupabaseAdmin().from('site_content').select('body_md, updated_by, updated_at').eq('key', KEY).maybeSingle()
  if (error) return NextResponse.json({ body: '', missing: /site_content/.test(error.message) })
  return NextResponse.json({ body: data?.body_md ?? '', updated_by: data?.updated_by ?? null, updated_at: data?.updated_at ?? null })
}

export async function PUT(req: NextRequest) {
  const user = await admin()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const b = await req.json().catch(() => ({}))
  if (typeof b.body !== 'string' || b.body.length > 50_000) return NextResponse.json({ error: 'body must be text (up to 50,000 characters)' }, { status: 400 })
  const db = createSupabaseAdmin()
  const { error } = await db.from('site_content').upsert({ key: KEY, body_md: b.body, updated_by: user.email ?? null, updated_at: new Date().toISOString() }, { onConflict: 'key' })
  if (error) return NextResponse.json({ error: /site_content/.test(error.message) ? 'Run docs/migrations/20261207_site_content.sql first' : error.message }, { status: 500 })
  for (const p of ['/about', '/boys/insight/about', '/girls/insight/about']) revalidatePath(p)
  try { await db.rpc('log_admin_activity', { p_admin_email: user.email!, p_action: 'about_page_saved', p_entity_type: 'site_content', p_entity_id: null, p_details: { key: KEY, chars: b.body.length } }) } catch { /* non-fatal */ }
  return NextResponse.json({ ok: true })
}

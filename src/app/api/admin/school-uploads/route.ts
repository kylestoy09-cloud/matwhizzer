// Admin → School Requests → Uploads (Kyle 2026-12-11): old match history coaches sent from the coach area's Import page.
//   GET              → { uploads }  new ones and the latest closed, each with a 1-hour download link
//   PATCH { id, status: 'imported' | 'declined', admin_note } → closed
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'

export async function GET() {
  if (!(await getAdminUser())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const db = createSupabaseAdmin()
  const { data, error } = await db.from('school_uploads').select('*').order('created_at', { ascending: false }).limit(200)
  if (error) return NextResponse.json({ uploads: [], needsMigration: true })
  const rows = data ?? []
  const { data: sch } = rows.length ? await db.from('schools').select('id, display_name').in('id', [...new Set(rows.map(r => r.school_id))]) : { data: [] }
  const sn = new Map((sch ?? []).map(s => [s.id, s.display_name]))
  const { data: links } = rows.length ? await db.storage.from('school-uploads').createSignedUrls(rows.map(r => r.path).filter(Boolean), 3600, { download: true }) : { data: [] }
  const url = new Map((links ?? []).map(l => [l.path, l.signedUrl]))
  return NextResponse.json({ uploads: rows.map(r => ({ ...r, school: sn.get(r.school_id) ?? `School ${r.school_id}`, url: url.get(r.path) ?? null })) })
}

export async function PATCH(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const b = await req.json().catch(() => ({}))
  if (!Number.isInteger(b.id) || !['imported', 'declined'].includes(b.status)) return NextResponse.json({ error: 'id and status are required' }, { status: 400 })
  const db = createSupabaseAdmin()
  const { error } = await db.from('school_uploads').update({ status: b.status, admin_note: String(b.admin_note ?? '').trim() || null, resolved_by: user.email ?? null, resolved_at: new Date().toISOString() }).eq('id', b.id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  await logAdmin(db, { admin_email: user.email ?? null, action: `school_upload_${b.status}`, entity_type: 'school_uploads', entity_id: String(b.id), details: {} })
  return NextResponse.json({ ok: true })
}

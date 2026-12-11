// Admin Settings → School Requests (Kyle 2026-12-11; src/lib/schoolRequests.ts): coaches' look changes to approve and
// history disputes to resolve. GET → open requests and the latest closed ones; PATCH { id, status, admin_note } →
// 'approved' (a look change goes live on the school: logo and colors everywhere it appears), 'declined' or 'resolved'
// (take_off: a disputed schedule event comes off the schedule too).
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { logAdmin } from '@/lib/adminLog'
import { LOOK_FIELDS } from '@/lib/schoolRequests'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })

export async function GET() {
  if (!(await getAdminUser())) return bad('Unauthorized', 401)
  const db = createSupabaseAdmin()
  const [open, closed] = await Promise.all([
    db.from('school_change_requests').select('*').eq('status', 'open').order('created_at'),
    db.from('school_change_requests').select('*').neq('status', 'open').order('created_at', { ascending: false }).limit(100),
  ])
  if (open.error) return NextResponse.json({ requests: [], needsMigration: true })
  const rows = [...(open.data ?? []), ...(closed.data ?? [])]
  const { data: sch } = rows.length ? await db.from('schools').select('id, display_name, logo_url, color_primary, color_secondary, color_tertiary, header_background').in('id', [...new Set(rows.map(r => r.school_id))]) : { data: [] }
  return NextResponse.json({ requests: rows, schools: sch ?? [] })
}

export async function PATCH(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return bad('Unauthorized', 401)
  const b = await req.json().catch(() => ({})) as { id?: number; status?: string; admin_note?: string; take_off?: boolean }
  if (!Number.isInteger(b.id) || !['approved', 'declined', 'resolved'].includes(String(b.status))) return bad('id and status are required')
  const db = createSupabaseAdmin()
  const { data: r } = await db.from('school_change_requests').select('*').eq('id', b.id!).maybeSingle()
  if (!r) return bad('No such request')
  if (r.status !== 'open') return bad('That request is already closed')
  let before: unknown = null
  // a disputed schedule event Kyle agrees shouldn't be there: off the schedule (hidden, never deleted)
  if (b.take_off) {
    if (r.kind !== 'schedule' || !r.event_id || !r.event_side) return bad('Only a schedule dispute takes an event off')
    const evT = `${r.event_side}_schedule_events`
    const { data: m } = await db.from(`${r.event_side}_schedule_matchups`).select('id').eq('event_id', r.event_id).eq('status', 'wrestled').limit(1)
    if (m?.length) return bad('That event was wrestled: it stays')
    before = (await db.from(evT).select('status, reason').eq('id', r.event_id).maybeSingle()).data
    const { error } = await db.from(evT).update({ status: 'hidden', reason: `Disputed by a coach; taken off by ${user.email}`, updated_at: new Date().toISOString() }).eq('id', r.event_id)
    if (error) return bad(error.message, 500)
  }
  if (b.status === 'approved') {
    if (r.kind !== 'look') return bad('Only a look change is approved; resolve a dispute')
    const upd: Record<string, string> = {}
    for (const k of LOOK_FIELDS) if (r.proposed?.[k]) upd[k] = r.proposed[k]
    // the older color columns other pages read follow the main ones
    if (upd.color_primary) upd.primary_color = upd.color_primary
    if (upd.color_secondary) upd.secondary_color = upd.color_secondary
    if (upd.color_tertiary) upd.tertiary_color = upd.color_tertiary
    before = (await db.from('schools').select(Object.keys(upd).join(', ')).eq('id', r.school_id).maybeSingle()).data
    const { error } = await db.from('schools').update(upd).eq('id', r.school_id)
    if (error) return bad(error.message, 500)
  }
  const { error } = await db.from('school_change_requests').update({ status: b.status, admin_note: String(b.admin_note ?? '').trim() || null, resolved_by: user.email ?? null, resolved_at: new Date().toISOString() }).eq('id', r.id)
  if (error) return bad(error.message, 500)
  await logAdmin(db, { admin_email: user.email ?? null, action: `school_request_${b.status}`, entity_type: 'school', entity_id: String(r.school_id), details: { id: r.id, kind: r.kind, before } })
  return NextResponse.json({ ok: true })
}

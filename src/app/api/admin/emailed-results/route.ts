// Results that arrived by email (emailed_results; src/app/api/inbound/track-email). Admin only.
//   GET   ?gender=M|F          → the open ones for that side (a dual whose side can't be told shows on both), other
//                                mail that came in (a forwarding confirmation), and whether the table / secret are there
//                                boys: `auto` (the on-arrival switch), each waiting dual's `gate` (exact match or why
//                                not), and `autoDone` (what went in on its own in the last 7 days)
//   PATCH { id, status }       → 'done' | 'dismissed' | 'new'
//   PATCH { id, action: 'import' }   → push one exact match through now (src/lib/autoImportEmail.ts)
//   PATCH { auto: boolean }    → the boys on-arrival switch
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { AUTO_BY, AUTO_KEY, autoImportOn, emailGate, tryAutoImport } from '@/lib/autoImportEmail'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(req: NextRequest) {
  if (!await getAdminUser()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const g = req.nextUrl.searchParams.get('gender') === 'F' ? 'F' : 'M'
  const { data, error } = await createSupabaseAdmin().from('emailed_results').select('*').eq('status', 'new').order('received_at', { ascending: false }).limit(200)
  const hooked = !!process.env.RESEND_WEBHOOK_SECRET
  if (error) return NextResponse.json({ ready: false, hooked, duals: [], other: [] })   // before the migration
  const rows = data ?? []
  const duals = rows.filter(r => r.kind === 'dual' && (r.gender == null || r.gender === g))
  if (g !== 'M') return NextResponse.json({ ready: true, hooked, duals, other: rows.filter(r => r.kind === 'other') })
  // boys: which of the waiting ones match exactly (and why the others don't), the switch, and what went in on its own
  const db = createSupabaseAdmin()
  const gated = []
  for (const r of duals.slice(0, 15)) gated.push({ ...r, gate: await emailGate(db, String(r.body)).then(x => ({ ok: x.ok, reasons: x.reasons })).catch(() => null) })
  const since = new Date(Date.now() - 7 * 864e5).toISOString()
  const { data: autoDone } = await db.from('emailed_results').select('id, received_at, handled_at, handled_by, meet_date, team1, team2, team1_score, team2_score, bouts').like('handled_by', `${AUTO_BY}%`).gte('handled_at', since).order('handled_at', { ascending: false }).limit(100)
  return NextResponse.json({ ready: true, hooked, duals: [...gated, ...duals.slice(15)], other: rows.filter(r => r.kind === 'other'), auto: await autoImportOn(db), autoDone: autoDone ?? [] })
}

export async function PATCH(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const b = await req.json().catch(() => ({}))
  const db = createSupabaseAdmin()
  if (typeof b.auto === 'boolean') {
    const { error } = await db.from('site_content').upsert({ key: AUTO_KEY, body_md: b.auto ? 'on' : 'off', updated_by: user.email ?? '', updated_at: new Date().toISOString() })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    try { await db.rpc('log_admin_activity', { p_admin_email: user.email ?? '', p_action: b.auto ? 'auto_import_on' : 'auto_import_off', p_entity_type: 'emailed_results', p_entity_id: AUTO_KEY, p_details: {} }) } catch { /* non-fatal */ }
    return NextResponse.json({ ok: true, auto: b.auto })
  }
  if (typeof b.id === 'string' && b.action === 'import') {
    const { data: row } = await db.from('emailed_results').select('email_id, body, status').eq('id', b.id).maybeSingle()
    if (!row) return NextResponse.json({ error: 'No such email' }, { status: 404 })
    if (row.status !== 'new') return NextResponse.json({ error: 'That one is already handled' }, { status: 409 })
    try { return NextResponse.json(await tryAutoImport(db, { email_id: row.email_id as string, body: String(row.body) }, { by: user.email ?? 'admin', force: true })) }
    catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 }) }
  }
  if (typeof b.id !== 'string' || !['new', 'done', 'dismissed'].includes(b.status)) return NextResponse.json({ error: 'id and status needed' }, { status: 400 })
  const { error } = await createSupabaseAdmin().from('emailed_results').update({ status: b.status, handled_by: b.status === 'new' ? null : user.email ?? null, handled_at: b.status === 'new' ? null : new Date().toISOString() }).eq('id', b.id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}

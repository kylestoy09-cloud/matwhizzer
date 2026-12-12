// Results that arrived by email (emailed_results; src/app/api/inbound/track-email). Admin only.
//   GET   ?gender=M|F          → the open ones for that side (a dual whose side can't be told shows on both), other
//                                mail that came in (a forwarding confirmation), and whether the table / secret are there
//   PATCH { id, status }       → 'done' | 'dismissed' | 'new'
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!await getAdminUser()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const g = req.nextUrl.searchParams.get('gender') === 'F' ? 'F' : 'M'
  const { data, error } = await createSupabaseAdmin().from('emailed_results').select('*').eq('status', 'new').order('received_at', { ascending: false }).limit(200)
  const hooked = !!process.env.RESEND_WEBHOOK_SECRET
  if (error) return NextResponse.json({ ready: false, hooked, duals: [], other: [] })   // before the migration
  const rows = data ?? []
  return NextResponse.json({ ready: true, hooked, duals: rows.filter(r => r.kind === 'dual' && (r.gender == null || r.gender === g)), other: rows.filter(r => r.kind === 'other') })
}

export async function PATCH(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const b = await req.json().catch(() => ({}))
  if (typeof b.id !== 'string' || !['new', 'done', 'dismissed'].includes(b.status)) return NextResponse.json({ error: 'id and status needed' }, { status: 400 })
  const { error } = await createSupabaseAdmin().from('emailed_results').update({ status: b.status, handled_by: b.status === 'new' ? null : user.email ?? null, handled_at: b.status === 'new' ? null : new Date().toISOString() }).eq('id', b.id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}

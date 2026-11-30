// History careers split by a spelling (Kyle 2026-11-29, Jordan Burroughs): the review list (src/lib/historySplits.ts)
// and Kyle's decisions. GET ?gender=M|F → pairs. POST { gender, key, action: 'merge' | 'two' | 'reopen', keep, drop, name }.
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { historySplits } from '@/lib/historySplits'
import { mergeHistoryProfiles } from '@/lib/historySplitMerge'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function GET(req: NextRequest) {
  if (!(await getAdminUser())) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const gender = req.nextUrl.searchParams.get('gender') === 'F' ? 'F' : 'M'
  const db = createSupabaseAdmin()
  const ready = !(await db.from('history_split_review').select('key').limit(1)).error
  try { return NextResponse.json({ pairs: await historySplits(db, gender), ready }) }
  catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }) }
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const b = await req.json().catch(() => null) as { gender?: string; key?: string; action?: string; keep?: string; drop?: string; name?: { first_name?: string; last_name?: string } } | null
  const gender = b?.gender === 'F' ? 'F' : 'M'
  if (!b?.key || !b.keep || !b.drop || b.key !== `${b.keep}|${b.drop}`) return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  const db = createSupabaseAdmin()
  const admin = user.email ?? null
  if (b.action === 'merge') {
    const fn = b.name?.first_name?.trim(), ln = b.name?.last_name?.trim()
    const r = await mergeHistoryProfiles(db, { gender, key: b.key, keep: b.keep, drop: b.drop, name: fn && ln ? { first_name: fn, last_name: ln } : null, admin })
    return NextResponse.json(r, { status: r.ok ? 200 : 409 })
  }
  if (b.action === 'two') {
    const r = await db.from('history_split_review').upsert({ key: b.key, gender, decision: 'two', kept_id: b.keep, dropped_id: b.drop, decided_by: admin, decided_at: new Date().toISOString() })
    if (r.error) return NextResponse.json({ ok: false, error: r.error.message }, { status: 500 })
    await logAdmin(db, { admin_email: admin, action: 'history_split_two', entity_type: 'wrestler', entity_id: b.keep, details: { other: b.drop } })
    return NextResponse.json({ ok: true })
  }
  if (b.action === 'reopen') {
    const r = await db.from('history_split_review').delete().eq('key', b.key).eq('decision', 'two')
    if (r.error) return NextResponse.json({ ok: false, error: r.error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }
  return NextResponse.json({ error: 'Bad action' }, { status: 400 })
}

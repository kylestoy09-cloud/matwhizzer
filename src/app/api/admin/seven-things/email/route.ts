// The 7 Things email from the hub (Kyle 2026-12-09, testing): GET ?gender&id → the email as fans get it (subject, html)
// and who it would go to; POST { gender, id, action: 'test' } → a test to the admin's own address; POST { action: 'send' }
// → the edition to its list (anyone not already sent it). Admins only.
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { editionEmail, listTable, loadEdition, recipients, sendTest, sendToList, sendsTable } from '@/lib/sevenThingsList'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(req: NextRequest) {
  const admin = await getAdminUser()
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const g = req.nextUrl.searchParams.get('gender') === 'F' ? 'F' : 'M'
  const db = createSupabaseAdmin()
  const e = await loadEdition(db, g, req.nextUrl.searchParams.get('id') ?? '')
  if (!e) return NextResponse.json({ error: 'No such edition' }, { status: 404 })
  const m = editionEmail(e, g, null)
  try {
    const [who, { count: onList }, { count: sent }] = await Promise.all([
      recipients(db, g, e),
      db.from(listTable(g)).select('user_id', { count: 'exact', head: true }),
      db.from(sendsTable(g)).select('user_id', { count: 'exact', head: true }).eq('edition_id', e.id).eq('status', 'sent'),
    ])
    return NextResponse.json({ subject: m.subject, html: m.html, onList: onList ?? 0, goesTo: who.length, sent: sent ?? 0 })
  } catch (err) {
    // before the migration: the preview still works
    return NextResponse.json({ subject: m.subject, html: m.html, onList: null, goesTo: null, sent: null, listError: (err as Error).message })
  }
}

export async function POST(req: NextRequest) {
  const admin = await getAdminUser()
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const b = await req.json().catch(() => ({}))
  const g = b.gender === 'F' ? 'F' : 'M'
  const db = createSupabaseAdmin()
  const e = await loadEdition(db, g, String(b.id ?? ''))
  if (!e) return NextResponse.json({ error: 'No such edition' }, { status: 404 })
  try {
    if (b.action === 'test') {
      if (!admin.email) return NextResponse.json({ error: 'Your account has no email' }, { status: 400 })
      const { data: mine } = await db.from(listTable(g)).select('token').eq('user_id', admin.id).maybeSingle()
      await sendTest(g, e, admin.email, (mine?.token as string | undefined) ?? null)
      return NextResponse.json({ ok: true, to: admin.email })
    }
    if (b.action === 'send') {
      if (e.status !== 'scheduled') return NextResponse.json({ error: 'Publish it first' }, { status: 400 })
      return NextResponse.json({ ok: true, ...(await sendToList(db, g, e)) })
    }
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 })
  }
}

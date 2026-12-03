// Seed Tournaments / Tournament Results tasks (Kyle 2026-12-03). Admin only.
//   GET ?gender=M|F&date=YYYY-MM-DD[&to=YYYY-MM-DD]&mode=seed|results → the day's (or span's) tournaments and how far each has got
//   POST { gender, task_id, date, mode } → clears the task (seed: every tournament seeded; results: every one has bouts)
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { tournamentDay } from '@/lib/tournamentDay'

export const dynamic = 'force-dynamic'
const DATE = /^\d{4}-\d\d-\d\d$/

export async function GET(req: NextRequest) {
  if (!await getAdminUser()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const sp = req.nextUrl.searchParams
  const date = sp.get('date') ?? ''
  if (!DATE.test(date)) return NextResponse.json({ error: 'date needed' }, { status: 400 })
  const to = sp.get('to')
  return NextResponse.json({ rows: await tournamentDay(sp.get('gender') === 'F' ? 'F' : 'M', date, sp.get('mode') === 'results' ? 'results' : 'seed', undefined, to && DATE.test(to) ? to : undefined) })
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const b = await req.json().catch(() => ({}))
  const g: 'M' | 'F' = b.gender === 'F' ? 'F' : 'M'
  if (!DATE.test(String(b.date ?? ''))) return NextResponse.json({ error: 'date needed' }, { status: 400 })
  const db = createSupabaseAdmin()
  const rows = await tournamentDay(g, b.date, b.mode === 'results' ? 'results' : 'seed', db)
  const open = rows.filter(r => (b.mode === 'results' ? r.bouts === 0 : r.kind === 'tournament' ? r.seeds === 0 : r.ranked === 0))
  if (open.length && !b.force) return NextResponse.json({ error: `${open.length} still to do: ${open.map(r => r.name).join(', ')}` }, { status: 409 })
  const { error } = await db.from('admin_tasks').update({ completed_at: new Date().toISOString(), completed_by: user.email ?? null }).eq('id', b.task_id).eq('gender', g)
  return error ? NextResponse.json({ error: error.message }, { status: 500 }) : NextResponse.json({ ok: true })
}

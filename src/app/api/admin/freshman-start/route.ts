// Freshman starting points (Kyle 2026-12-04). Admin only. src/lib/freshmanStart.ts
//   GET  ?gender=M|F → the qualified freshmen (best result, band default, Kyle's points once set)
//   POST { gender, items: [{ roster_line_id, points }] } → saves Kyle's points
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { qualifiedFreshmen, savePoints } from '@/lib/freshmanStart'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function GET(req: NextRequest) {
  if (!await getAdminUser()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return NextResponse.json(await qualifiedFreshmen(req.nextUrl.searchParams.get('gender') === 'F' ? 'F' : 'M'))
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const b = await req.json().catch(() => ({}))
  const g: 'M' | 'F' = b.gender === 'F' ? 'F' : 'M'
  const items = (Array.isArray(b.items) ? b.items : []).map((i: { roster_line_id: unknown; points: unknown }) => ({ roster_line_id: String(i.roster_line_id), points: Number(i.points) }))
  const db = createSupabaseAdmin()
  const out = await savePoints(g, items, user.email ?? null, db)
  if (out.error) return NextResponse.json(out, { status: 400 })
  await logAdmin(db, { admin_email: user.email ?? null, action: 'freshman_start_points', entity_type: 'freshman_start_points', entity_id: null, details: { gender: g, items } })
  return NextResponse.json(out)
}

// Coach area → requests to Mat Whizzer (Kyle 2026-12-11; src/lib/schoolRequests.ts).
//   GET ?school&program                                   → this program's requests, newest first
//   POST { school, program, kind: 'look', proposed }       → asks for a new logo / colors (we approve)
//   POST { school, program, kind, action: 'confirm' }      → trophy case / all-time lineup / postseason history is right
//   POST { school, program, kind, action: 'dispute', note } → it's wrong, and what's wrong (required) → alert to Kyle
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { requireCoach, type Program } from '@/lib/auth/coachAccess'
import { LOOK_FIELDS, alertRequest, type RequestKind } from '@/lib/schoolRequests'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
const HISTORY: RequestKind[] = ['trophy_case', 'all_time_lineup', 'postseason_history']
const HEX = /^#[0-9a-f]{6}$/i

export async function GET(req: NextRequest) {
  const school = Number(req.nextUrl.searchParams.get('school'))
  const program = req.nextUrl.searchParams.get('program') as Program
  if (!(await requireCoach(school, program))) return bad('Unauthorized', 401)
  const { data, error } = await createSupabaseAdmin().from('school_change_requests').select('*').eq('school_id', school).eq('program', program).order('created_at', { ascending: false }).limit(100)
  if (error) return NextResponse.json({ requests: [], needsMigration: true })
  return NextResponse.json({ requests: data })
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({})) as { school?: number; program?: Program; kind?: RequestKind; action?: string; proposed?: Record<string, unknown>; note?: string }
  const school = Number(b.school), program = b.program ?? null
  const c = await requireCoach(school, program)
  if (!c || !program) return bad('Unauthorized', 401)
  let row: Record<string, unknown>
  if (b.kind === 'look') {
    const proposed: Record<string, string> = {}
    for (const k of LOOK_FIELDS) {
      const v = String(b.proposed?.[k] ?? '').trim()
      if (!v) continue
      if (k === 'logo_url') { if (!/^https:\/\//.test(v)) return bad('Upload the logo first'); proposed[k] = v }
      else { if (!HEX.test(v)) return bad('Colors look like #0b1f3a'); proposed[k] = v.toLowerCase() }
    }
    if (!Object.keys(proposed).length) return bad('Change the logo or a color first')
    row = { kind: 'look', action: 'change', proposed, note: String(b.note ?? '').trim().slice(0, 1000) || null }
  } else if (HISTORY.includes(b.kind as RequestKind) && (b.action === 'confirm' || b.action === 'dispute')) {
    const note = String(b.note ?? '').trim().slice(0, 2000)
    if (b.action === 'dispute' && note.length < 10) return bad('Tell us what’s wrong so we can fix it')
    row = { kind: b.kind, action: b.action, note: note || null, status: b.action === 'confirm' ? 'resolved' : 'open' }
  } else return bad('Unknown request')
  const db = createSupabaseAdmin()
  const { data, error } = await db.from('school_change_requests').insert({ ...row, school_id: school, program, created_by_user: c.userId, created_by_email: c.email }).select('*').single()
  if (error) return bad(/relation|does not exist/.test(error.message) ? 'Run docs/migrations/20261211_coach_portal_2.sql first' : error.message, 500)
  await logAdmin(db, { admin_email: c.email, action: `coach_request_${row.action}`, entity_type: 'school', entity_id: String(school), details: { program, kind: row.kind, id: data.id } })
  if (!c.isAdmin) await alertRequest(db, data)
  return NextResponse.json({ request: data })
}

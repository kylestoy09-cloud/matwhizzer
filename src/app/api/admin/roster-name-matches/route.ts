// Name Matches tab of the roster grade import tool (Kyle 2026-12-11; src/lib/rosterNameMatches.ts). Admin only.
//   GET  ?gender=M|F                                   → { rows }
//   POST { gender, line, action: 'link', wrestler_id } → links the roster line to that profile
//   POST { gender, line, action: 'new' }               → makes a profile from the line
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { isAdminUser } from '@/lib/auth/isAdminUser'
import { getWorkingSeason } from '@/lib/season-context'
import { listNameMatches, linkLine, newProfileForLine } from '@/lib/rosterNameMatches'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'
export const maxDuration = 120
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
async function admin() {
  const sb = await createSupabaseServer()
  const { data: { user } } = await sb.auth.getUser()
  return user && (await isAdminUser(user.id)) ? user : null
}
const genderOf = (v: unknown) => (v === 'F' ? 'F' : v === 'M' ? 'M' : null)

export async function GET(req: NextRequest) {
  if (!(await admin())) return bad('Unauthorized', 401)
  const g = genderOf(req.nextUrl.searchParams.get('gender'))
  if (!g) return bad('gender is required')
  const db = createSupabaseAdmin()
  const season = await getWorkingSeason(g)
  return NextResponse.json({ rows: await listNameMatches(db, g, season.id) })
}

export async function POST(req: NextRequest) {
  const user = await admin()
  if (!user) return bad('Unauthorized', 401)
  const b = await req.json().catch(() => ({})) as { gender?: string; line?: string; action?: string; wrestler_id?: string }
  const g = genderOf(b.gender)
  if (!g || !b.line) return bad('gender and line are required')
  const db = createSupabaseAdmin()
  const r = b.action === 'link' && b.wrestler_id ? await linkLine(db, g, b.line, b.wrestler_id)
    : b.action === 'new' ? await newProfileForLine(db, g, b.line) : { error: 'Unknown action' }
  if ('error' in r) return bad(r.error!)
  await logAdmin(db, { admin_email: user.email ?? null, action: 'roster_name_match', details: { gender: g, line: b.line, action: b.action, wrestler_id: b.wrestler_id ?? ('id' in r ? r.id : null) } })
  return NextResponse.json({ ok: true })
}

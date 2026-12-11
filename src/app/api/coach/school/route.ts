// Coach area → School (Kyle 2026-12-11): the coach edits the school profile — "everything on the school profile from
// school links, twitter, images, all of it outside of groups, districts, regions, county, address (the things that
// are njsiaa driven or concrete)". GET ?school&program → the profile (editable + locked values); PATCH { school,
// program, fields } saves the editable ones. School-wide values (one row per school), so the boys and girls pages
// share them. Logged as the coach.
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { requireCoach, type Program } from '@/lib/auth/coachAccess'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
const HEX = /^#[0-9a-f]{6}$/i

// what a coach may change (and how it's checked)
const COACH_FIELDS = ['mascot', 'nickname', 'short_name', 'founded_year', 'website_url', 'twitter_handle', 'facebook_url', 'instagram_handle',
  'color_primary', 'color_secondary', 'color_tertiary', 'header_background', 'logo_url', 'logo_direction'] as const
const LOCKED = 'display_name, town, county, address, section, classification, athletic_conference'

export async function GET(req: NextRequest) {
  const school = Number(req.nextUrl.searchParams.get('school'))
  const program = req.nextUrl.searchParams.get('program') as Program
  if (!(await requireCoach(school, program))) return bad('Unauthorized', 401)
  const db = createSupabaseAdmin()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let r: { data: any; error: { message: string } | null } = await db.from('schools').select(`${COACH_FIELDS.join(', ')}, ${LOCKED}`).eq('id', school).maybeSingle()
  if (r.error) r = await db.from('schools').select(`${COACH_FIELDS.filter(f => f !== 'instagram_handle').join(', ')}, ${LOCKED}`).eq('id', school).maybeSingle()   // before the coach-portal migration
  if (r.error || !r.data) return bad(r.error?.message ?? 'No such school', 500)
  const side = program === 'F' ? 'girls' : 'boys'
  const { data: prof } = await db.from(`${side}_school_profiles`).select('section, classification').eq('school_id', school).maybeSingle()
  const row = r.data as unknown as Record<string, unknown>
  return NextResponse.json({ school: { ...row, section: prof?.section ?? row.section, classification: prof?.classification ?? row.classification } })
}

function clean(f: string, v: unknown): unknown | { error: string } {
  const s = String(v ?? '').trim()
  if (!s) return null
  if (f.startsWith('color_') || f === 'header_background') return HEX.test(s) ? s.toLowerCase() : { error: 'Colors look like #0b1f3a' }
  if (f === 'founded_year') { const y = Number(s); return Number.isInteger(y) && y > 1800 && y <= new Date().getFullYear() ? y : { error: 'A year like 1972' } }
  if (f === 'website_url' || f === 'facebook_url' || f === 'logo_url') {
    const u = /^https?:\/\//i.test(s) ? s : `https://${s}`
    try { new URL(u); return u.slice(0, 500) } catch { return { error: 'That isn’t a web address' } }
  }
  if (f === 'twitter_handle' || f === 'instagram_handle') return s.replace(/^https?:\/\/(www\.)?(twitter|x|instagram)\.com\//i, '').replace(/^@/, '').replace(/\/.*$/, '').slice(0, 50)
  if (f === 'logo_direction') return ['left', 'right', 'center'].includes(s) ? s : { error: 'left, right or center' }
  return s.slice(0, 100)
}

export async function PATCH(req: NextRequest) {
  const b = await req.json().catch(() => ({})) as { school?: number; program?: Program; fields?: Record<string, unknown> }
  const school = Number(b.school)
  const c = await requireCoach(school, b.program ?? null)
  if (!c) return bad('Unauthorized', 401)
  const upd: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(b.fields ?? {})) {
    if (!(COACH_FIELDS as readonly string[]).includes(k)) return bad(`${k} can’t be changed here`)
    const val = clean(k, v)
    if (val && typeof val === 'object' && 'error' in (val as object)) return bad((val as { error: string }).error)
    upd[k] = val
  }
  if (!Object.keys(upd).length) return bad('Nothing to save')
  // the older color columns other pages read follow the main ones
  if ('color_primary' in upd) upd.primary_color = upd.color_primary
  if ('color_secondary' in upd) upd.secondary_color = upd.color_secondary
  if ('color_tertiary' in upd) upd.tertiary_color = upd.color_tertiary
  const db = createSupabaseAdmin()
  const { data: before } = await db.from('schools').select(Object.keys(upd).join(', ')).eq('id', school).maybeSingle()
  const { error } = await db.from('schools').update(upd).eq('id', school)
  if (error) return bad(error.message, 500)
  await logAdmin(db, { admin_email: c.email, action: 'coach_school_profile', entity_type: 'school', entity_id: String(school), details: { program: b.program, before, after: upd, preview: c.isAdmin } })
  return NextResponse.json({ ok: true })
}

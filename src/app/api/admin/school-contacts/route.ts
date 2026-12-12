// School Contacts (Kyle 2026-12-11, Admin Settings, universal). GET → every school with an active program and its
// contacts (src/lib/schoolContacts.ts). PATCH { school_id, field, value } saves one value:
//   ad_name, ad_email, ad_phone, county            → schools (one value per school, the current season's)
//   street, town, zip                              → schools.addr_street / addr_town / addr_zip, and schools.address
//                                                     rewritten from the three ("street, town, NJ zip")
//   coach_name_M|F, coach_email_M|F                → the program's coach for the season ({side}_coaches); a co-op
//                                                     member's coach is the co-op's (the client sends that school)
//   media_M|F, whizzer_M|F (value true/false)      → school_program_partners.media_contact / whizzer_account
//     media on also makes the program a partner (via 'email': the results get emailed to us; Kyle 2026-12-11), on
//     partner_school (a co-op's school) when given; media off takes back a partner mark that came from it
// A typed value is marked 'staff' in school_contact_sources; PATCH { school_id, field, source } sets the mark alone
// ('ai' | 'staff' | 'confirmed', null clears it). Every change is logged.
import { badEmailError } from '@/lib/badEmails'
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getNewestSeason } from '@/lib/season-context'
import { joinAddress, loadSchoolContacts, splitAddress } from '@/lib/schoolContacts'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })

export async function GET() {
  if (!(await getAdminUser())) return bad('Unauthorized', 401)
  const season = await getNewestSeason()
  try {
    const out = await loadSchoolContacts(createSupabaseAdmin(), season.id)
    return NextResponse.json({ season: season.label, ...out })
  } catch (e) {
    return bad(e instanceof Error ? e.message : String(e), 500)
  }
}

const SCHOOL_FIELDS = ['ad_name', 'ad_email', 'ad_phone', 'county'] as const
const ADDR: Record<string, 'addr_street' | 'addr_town' | 'addr_zip'> = { street: 'addr_street', town: 'addr_town', zip: 'addr_zip' }
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function clean(field: string, v: unknown): string | null | { error: string } {
  const s = String(v ?? '').trim()
  if (!s) return null
  if (field.includes('email')) {
    const e = s.toLowerCase()
    return EMAIL.test(e) ? e : { error: 'That isn’t an email address' }
  }
  if (field === 'zip') {
    const d = s.replace(/\D/g, '')
    return /^\d{5}(\d{4})?$/.test(d) ? d.slice(0, 5) : { error: 'A zip is 5 digits' }
  }
  if (field === 'ad_phone') {
    const d = s.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '')
    if (d.length < 10) return { error: 'A phone needs 10 digits' }
    const ext = d.length > 10 ? ` x${d.slice(10)}` : ''
    return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6, 10)}${ext}`
  }
  return s.slice(0, 200)
}

export async function PATCH(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return bad('Unauthorized', 401)
  const b = await req.json().catch(() => ({})) as { school_id?: number; field?: string; value?: unknown; source?: string | null; partner_school?: number }
  const id = Number(b.school_id)
  const field = String(b.field ?? '')
  if (!Number.isInteger(id) || !field) return bad('school_id and field are required')
  const db = createSupabaseAdmin()
  const by = user.email ?? null

  // the source mark alone
  if ('source' in b && !('value' in b)) {
    if (b.source == null) {
      const { error } = await db.from('school_contact_sources').delete().eq('school_id', id).eq('field', field)
      if (error) return bad(error.message, 500)
    } else {
      if (!['ai', 'staff', 'confirmed'].includes(b.source)) return bad('Unknown source')
      const { error } = await db.from('school_contact_sources').upsert({ school_id: id, field, source: b.source, updated_by: by, updated_at: new Date().toISOString() }, { onConflict: 'school_id,field' })
      if (error) return bad(error.message, 500)
    }
    await logAdmin(db, { admin_email: by, action: 'school_contact_source', entity_type: 'school', entity_id: String(id), details: { field, source: b.source } })
    return NextResponse.json({ ok: true })
  }

  // contacted on social media (Kyle 2026-12-12): one check per program's coach, kept on the coach's school
  const soc = /^social_(M|F)$/.exec(field)
  if (soc) {
    const on = b.value === true, now = new Date().toISOString()
    const { error } = await db.from('school_program_partners').upsert({ school_id: id, program: soc[1], social_contacted: on, social_at: on ? now : null, social_by: on ? by : null, updated_by: by, updated_at: now }, { onConflict: 'school_id,program' })
    if (error) return bad(/social_/.test(error.message) ? 'Run docs/migrations/20261212_school_contacts_social.sql first' : error.message, 500)
    await logAdmin(db, { admin_email: by, action: 'school_social_contact', entity_type: 'school', entity_id: String(id), details: { program: soc[1], on } })
    return NextResponse.json({ ok: true, value: on })
  }

  const flag = /^(media|whizzer)_(M|F)$/.exec(field)
  if (flag) {
    const on = b.value === true
    const set = flag[1] === 'media'
      ? { media_contact: on, media_on_at: on ? new Date().toISOString() : null }
      : { whizzer_account: on }
    const { error } = await db.from('school_program_partners').upsert({ school_id: id, program: flag[2], ...set, updated_by: by, updated_at: new Date().toISOString() }, { onConflict: 'school_id,program' })
    if (error) return bad(error.message, 500)
    if (flag[1] === 'media') {
      // a media contact = a partner (Kyle 2026-12-11: "i thought it was the Media Contact check")
      const ps = Number(b.partner_school) || id
      const { data: cur } = await db.from('school_program_partners').select('partner, partner_via').eq('school_id', ps).eq('program', flag[2]).maybeSingle()
      const now = new Date().toISOString()
      if (on && !cur?.partner) await db.from('school_program_partners').upsert({ school_id: ps, program: flag[2], partner: true, partner_since: now, partner_via: 'email', updated_by: by, updated_at: now }, { onConflict: 'school_id,program' })
      if (!on && cur?.partner && cur.partner_via === 'email') await db.from('school_program_partners').update({ partner: false, partner_since: null, partner_via: null, updated_by: by, updated_at: now }).eq('school_id', ps).eq('program', flag[2])
    }
    await logAdmin(db, { admin_email: by, action: flag[1] === 'media' ? 'school_media_contact' : 'school_whizzer_account', entity_type: 'school', entity_id: String(id), details: { program: flag[2], on } })
    return NextResponse.json({ ok: true, value: on })
  }

  const val = clean(field, b.value)
  if (val && typeof val === 'object') return bad(val.error)
  // an email marked bad for this school is refused (Kyle 2026-12-11)
  if (field.includes('email') && val) { const no = await badEmailError(db, id, val); if (no) return bad(no) }
  let before: unknown = null

  if (ADDR[field]) {
    // the three parts (the line split when they aren't filled yet), one changed, and the full line rewritten
    const { data: s, error: rErr } = await db.from('schools').select('address, addr_street, addr_town, addr_zip').eq('id', id).maybeSingle()
    if (rErr || !s) return bad(rErr?.message ?? 'No such school', 500)
    const parts = s.addr_street || s.addr_town || s.addr_zip ? { street: s.addr_street, town: s.addr_town, zip: s.addr_zip } : (splitAddress(s.address) ?? { street: s.address, town: null, zip: null })
    before = { ...parts, address: s.address }
    const next = { ...parts, [field]: val }
    const { error } = await db.from('schools').update({ addr_street: next.street, addr_town: next.town, addr_zip: next.zip, address: joinAddress(next.street, next.town, next.zip) }).eq('id', id)
    if (error) return bad(error.message, 500)
  } else if ((SCHOOL_FIELDS as readonly string[]).includes(field)) {
    const { data: s } = await db.from('schools').select(field).eq('id', id).maybeSingle()
    before = (s as Record<string, unknown> | null)?.[field] ?? null
    const { error } = await db.from('schools').update({ [field]: val }).eq('id', id)
    if (error) return bad(error.message, 500)
  } else {
    const m = /^coach_(name|email)_(M|F)$/.exec(field)
    if (!m) return bad('Unknown field')
    const table = m[2] === 'F' ? 'girls_coaches' : 'boys_coaches'
    const col = m[1] === 'name' ? 'name' : 'email'
    const season = (await getNewestSeason()).id   // coaches are kept for the newest season (as microcheck saves them)
    const { data: existing } = await db.from(table).select('id, name, email').eq('school_id', id).eq('season_id', season).eq('is_active', true).maybeSingle()
    before = existing?.[col] ?? null
    if (existing) {
      const { error } = await db.from(table).update({ [col]: val }).eq('id', existing.id)
      if (error) return bad(error.message, 500)
    } else if (val) {
      if (col === 'email') return bad('Add the coach’s name first')
      const { error } = await db.from(table).insert({ school_id: id, season_id: season, name: val, is_active: true })
      if (error) return bad(error.message, 500)
    }
  }

  // a typed value is staff-sourced; a cleared value has no source
  if (val) await db.from('school_contact_sources').upsert({ school_id: id, field, source: 'staff', updated_by: by, updated_at: new Date().toISOString() }, { onConflict: 'school_id,field' })
  else await db.from('school_contact_sources').delete().eq('school_id', id).eq('field', field)
  await logAdmin(db, { admin_email: by, action: 'school_contact_edit', entity_type: 'school', entity_id: String(id), details: { field, before, after: val } })
  return NextResponse.json({ ok: true, value: val })
}

// Outreach emails from School Contacts (Kyle 2026-12-11; src/lib/outreach.ts). Admin only.
//   GET               → { me, templates: { coach, ad }, log: [{ id, school_id, program, role, email, drafted_at }] }
//   PUT { key, subject, body }                     → saves a template
//   POST { school_id, program, role, email }       → logs that a draft was opened for this contact
//   DELETE ?id                                     → removes a log row (opened by mistake, not sent)
//   DELETE ?school_id&program                      → removes every mark for that program's coach (Emailed unchecked)
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { DEFAULT_TEMPLATES, type TemplateKey } from '@/lib/outreach'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
const KEYS: TemplateKey[] = ['coach', 'ad', 'tournament']

export async function GET() {
  const user = await getAdminUser()
  if (!user) return bad('Unauthorized', 401)
  const db = createSupabaseAdmin()
  const [t, l] = await Promise.all([
    db.from('outreach_templates').select('key, subject, body'),
    db.from('school_outreach').select('id, school_id, program, role, email, drafted_at').order('drafted_at', { ascending: false }).limit(5000),
  ])
  const templates = { ...DEFAULT_TEMPLATES }
  for (const r of t.data ?? []) templates[r.key as TemplateKey] = { subject: r.subject, body: r.body }
  return NextResponse.json({ me: user.email ?? null, templates, log: l.data ?? [], needsMigration: !!(t.error || l.error) })
}

export async function PUT(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return bad('Unauthorized', 401)
  const b = await req.json().catch(() => ({})) as { key?: string; subject?: string; body?: string }
  if (!KEYS.includes(b.key as TemplateKey)) return bad('Unknown template')
  const subject = String(b.subject ?? '').trim().slice(0, 300)
  const body = String(b.body ?? '').trim().slice(0, 5000)
  if (!subject || !body) return bad('A template needs a subject and a body')
  const db = createSupabaseAdmin()
  const { error } = await db.from('outreach_templates').upsert({ key: b.key, subject, body, updated_by: user.email ?? null, updated_at: new Date().toISOString() }, { onConflict: 'key' })
  if (error) return bad(/key_check/.test(error.message) ? 'Run docs/migrations/20261213_tournament_contacts.sql in the Supabase SQL editor first.' : error.message, 500)
  await logAdmin(db, { admin_email: user.email ?? null, action: 'outreach_template_saved', details: { key: b.key } })
  return NextResponse.json({ ok: true })
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return bad('Unauthorized', 401)
  const b = await req.json().catch(() => ({})) as { school_id?: number; program?: string | null; role?: string; email?: string; manual?: boolean }
  const id = Number(b.school_id)
  // manual (Kyle 2026-12-12): the Emailed check on School Contacts, for an email sent outside this page; a coach with
  // no email on file is logged as 'manual'
  if (b.manual && !b.email) b.email = 'manual'
  if (!Number.isInteger(id) || !['ad', 'coach'].includes(String(b.role)) || !b.email) return bad('school_id, role and email are required')
  const program = b.role === 'coach' && (b.program === 'M' || b.program === 'F') ? b.program : null
  const { data, error } = await createSupabaseAdmin().from('school_outreach')
    .insert({ school_id: id, program, role: b.role, email: String(b.email).toLowerCase(), drafted_by: user.email ?? null })
    .select('id, school_id, program, role, email, drafted_at').single()
  if (error) return bad(error.message, 500)
  return NextResponse.json({ ok: true, row: data })
}

export async function DELETE(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return bad('Unauthorized', 401)
  // the Emailed check turned off: every mark for that coach goes (?school_id=&program=)
  const sp = req.nextUrl.searchParams
  if (sp.get('school_id')) {
    const school = Number(sp.get('school_id')), program = sp.get('program')
    if (!Number.isInteger(school) || (program !== 'M' && program !== 'F')) return bad('school_id and program are required')
    const { error } = await createSupabaseAdmin().from('school_outreach').delete().eq('school_id', school).eq('role', 'coach').eq('program', program)
    if (error) return bad(error.message, 500)
    return NextResponse.json({ ok: true })
  }
  const id = Number(sp.get('id'))
  if (!Number.isInteger(id)) return bad('id is required')
  const { error } = await createSupabaseAdmin().from('school_outreach').delete().eq('id', id)
  if (error) return bad(error.message, 500)
  return NextResponse.json({ ok: true })
}

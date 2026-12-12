// School Contacts → To do (Kyle 2026-12-11: "a list i can just scroll down of all the schools, contact name - email
// button ... each school with a boys and girls program should have 3 contacts, ad, boys coach, girls coach ... as my
// guys add more emails to the list, add them to the bottom ... once i click the button ... that contact gets marked as
// sent and goes into a completed tab"). Every contact with an email: a school's AD, and each program's coach (a co-op's
// coach once, at the co-op's school). outreach_queue keeps when each was first seen; sent = a school_outreach row.
//   GET → { todo: [...], done: [...], untouched: [...] }  todo oldest first (new ones at the bottom), done newest sent
//         first, untouched = every coach with no email sent and no socials check (Kyle 2026-12-12)
import { NextRequest, NextResponse } from 'next/server'
import { logAdmin } from '@/lib/adminLog'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getNewestSeason } from '@/lib/season-context'
import { loadSchoolContacts, PROGRAMS } from '@/lib/schoolContacts'

export const dynamic = 'force-dynamic'

type Item = { key: string; school_id: number; school: string; team_school: string; role: 'ad' | 'coach'; program: 'M' | 'F' | null; name: string | null; email: string }
const ROLE_ORDER = (i: Item) => (i.role === 'ad' ? 0 : i.program === 'M' ? 1 : 2)

export async function GET() {
  if (!(await getAdminUser())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const db = createSupabaseAdmin()
  const season = await getNewestSeason()
  const { rows, needsSocial } = await loadSchoolContacts(db, season.id)
  // every program's coach (a co-op's once), for the Not touched list (Kyle 2026-12-12)
  const coaches: { key: string; school_id: number; school: string; team_school: string; program: 'M' | 'F'; name: string | null; email: string | null; social: boolean }[] = []
  const items = new Map<string, Item>()
  const add = (i: Omit<Item, 'key'>) => {
    const email = i.email.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return
    const key = `${i.school_id}:${i.role}:${i.program ?? ''}:${email}`
    if (!items.has(key)) items.set(key, { ...i, email, key })
  }
  for (const r of rows) {
    if (r.adEmail) add({ school_id: r.id, school: r.name, team_school: r.name, role: 'ad', program: null, name: r.adName, email: r.adEmail })
    for (const p of PROGRAMS) {
      const s = r.programs[p]
      // a co-op member school's coach is the co-op's, listed once at the co-op's school
      if (!s || s.kind === 'member') continue
      coaches.push({ key: `${s.coachSchoolId}:${p}`, school_id: s.coachSchoolId, school: r.name, team_school: s.kind === 'own' ? r.name : s.coopName ?? r.name, program: p, name: s.coach, email: s.coachEmail, social: s.social })
      if (!s.coachEmail) continue
      add({ school_id: s.coachSchoolId, school: r.name, team_school: s.kind === 'own' ? r.name : s.coopName ?? r.name, role: 'coach', program: p, name: s.coach, email: s.coachEmail })
    }
  }
  // emails marked bad for their school are off both lists (Kyle 2026-12-11)
  const bad = new Set<string>()
  { const { data } = await db.from('bad_contact_emails').select('school_id, email'); for (const r of data ?? []) bad.add(`${r.school_id}|${r.email}`) }
  const all = [...items.values()].filter(i => !bad.has(`${i.school_id}|${i.email}`))
  // first seen: a contact new to the list goes in now (the first batch all together, so it sorts by school)
  const now = new Date().toISOString()
  let needsMigration = false
  for (let i = 0; i < all.length; i += 500) {
    const { error } = await db.from('outreach_queue').upsert(all.slice(i, i + 500).map(x => ({ key: x.key, school_id: x.school_id, role: x.role, program: x.program, email: x.email, first_seen_at: now })), { onConflict: 'key', ignoreDuplicates: true })
    if (error) { needsMigration = true; break }
  }
  const seen = new Map<string, string>()
  if (!needsMigration) {
    for (let from = 0; ; from += 1000) {
      const { data } = await db.from('outreach_queue').select('key, first_seen_at').range(from, from + 999)
      for (const r of data ?? []) seen.set(r.key, r.first_seen_at)
      if (!data || data.length < 1000) break
    }
  }
  const sent = new Map<string, { id: number; drafted_at: string }>()
  const coachEmailed = new Set<string>()   // school:program with any email to its coach on the log
  for (let from = 0; ; from += 1000) {
    const { data } = await db.from('school_outreach').select('id, school_id, role, program, email, drafted_at').order('drafted_at', { ascending: false }).range(from, from + 999)
    for (const r of data ?? []) { const k = `${r.school_id}:${r.role}:${r.program ?? ''}:${String(r.email).toLowerCase()}`; if (!sent.has(k)) sent.set(k, { id: r.id, drafted_at: r.drafted_at }); if (r.role === 'coach' && r.program) coachEmailed.add(`${r.school_id}:${r.program}`) }
    if (!data || data.length < 1000) break
  }
  const withMeta = all.map(i => ({ ...i, first_seen_at: seen.get(i.key) ?? now, sent: sent.get(i.key) ?? null }))
  const todo = withMeta.filter(i => !i.sent).sort((a, b) => a.first_seen_at.localeCompare(b.first_seen_at) || a.school.localeCompare(b.school) || ROLE_ORDER(a) - ROLE_ORDER(b))
  const done = withMeta.filter(i => i.sent).sort((a, b) => b.sent!.drafted_at.localeCompare(a.sent!.drafted_at))
  // Not touched: coaches with no email sent and no socials check, by school. One with an email marked bad shows
  // without it (it was cleared off the contact).
  const untouched = coaches.filter(c => !c.social && !coachEmailed.has(c.key))
    .map(c => ({ ...c, email: c.email && !bad.has(`${c.school_id}|${c.email.trim().toLowerCase()}`) ? c.email.trim().toLowerCase() : null }))
    .sort((a, b) => a.school.localeCompare(b.school) || a.program.localeCompare(b.program))
  return NextResponse.json({ todo, done, untouched, coachCount: coaches.length, needsSocial, needsMigration }, { headers: { 'Cache-Control': 'private, no-store' } })
}

// Bad email (Kyle 2026-12-11: "let me mark an email as bad - this removes it from the list and anytime someone is adding
// emails, if they come across that one for that person, reject it"). POST { school_id, role, program, email, name }:
// listed in bad_contact_emails for that school, cleared off the contact (the AD or coach email goes blank, so it shows
// as missing again) and left out of To do / Completed. Saving it there again is refused (src/lib/badEmails.ts).
export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const b = await req.json().catch(() => ({})) as { school_id?: number; role?: string; program?: string | null; email?: string; name?: string | null }
  const school = Number(b.school_id), email = String(b.email ?? '').trim().toLowerCase()
  const role = b.role === 'ad' ? 'ad' : b.role === 'coach' ? 'coach' : null
  const program = b.program === 'M' || b.program === 'F' ? b.program : null
  if (!Number.isInteger(school) || !email || !role || (role === 'coach' && !program)) return NextResponse.json({ error: 'school_id, role, program and email' }, { status: 400 })
  const db = createSupabaseAdmin()
  const { error } = await db.from('bad_contact_emails').upsert({ email, school_id: school, role, program, name: b.name ?? null, marked_by: user.email ?? null }, { onConflict: 'email,school_id' })
  if (error) return NextResponse.json({ error: /bad_contact_emails/.test(error.message) ? 'Run docs/migrations/20261211_bad_contact_emails.sql first' : error.message }, { status: 500 })
  // clear it off the contact, only where it's still that email
  if (role === 'ad') await db.from('schools').update({ ad_email: null }).eq('id', school).ilike('ad_email', email)
  else await db.from(program === 'F' ? 'girls_coaches' : 'boys_coaches').update({ email: null }).eq('school_id', school).eq('is_active', true).ilike('email', email)
  await logAdmin(db, { admin_email: user.email ?? null, action: 'contact_email_bad', entity_type: 'school', entity_id: String(school), details: { role, program, email } })
  return NextResponse.json({ ok: true })
}

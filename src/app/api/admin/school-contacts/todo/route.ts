// School Contacts → To do (Kyle 2026-12-11: "a list i can just scroll down of all the schools, contact name - email
// button ... each school with a boys and girls program should have 3 contacts, ad, boys coach, girls coach ... as my
// guys add more emails to the list, add them to the bottom ... once i click the button ... that contact gets marked as
// sent and goes into a completed tab"). Every contact with an email: a school's AD, and each program's coach (a co-op's
// coach once, at the co-op's school). outreach_queue keeps when each was first seen; sent = a school_outreach row.
//   GET → { todo: [...], done: [...] }  todo oldest first (new ones at the bottom), done newest sent first
import { NextResponse } from 'next/server'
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
  const { rows } = await loadSchoolContacts(db, season.id)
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
      if (!s || s.kind === 'member' || !s.coachEmail) continue
      add({ school_id: s.coachSchoolId, school: r.name, team_school: s.kind === 'own' ? r.name : s.coopName ?? r.name, role: 'coach', program: p, name: s.coach, email: s.coachEmail })
    }
  }
  const all = [...items.values()]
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
  for (let from = 0; ; from += 1000) {
    const { data } = await db.from('school_outreach').select('id, school_id, role, program, email, drafted_at').order('drafted_at', { ascending: false }).range(from, from + 999)
    for (const r of data ?? []) { const k = `${r.school_id}:${r.role}:${r.program ?? ''}:${String(r.email).toLowerCase()}`; if (!sent.has(k)) sent.set(k, { id: r.id, drafted_at: r.drafted_at }) }
    if (!data || data.length < 1000) break
  }
  const withMeta = all.map(i => ({ ...i, first_seen_at: seen.get(i.key) ?? now, sent: sent.get(i.key) ?? null }))
  const todo = withMeta.filter(i => !i.sent).sort((a, b) => a.first_seen_at.localeCompare(b.first_seen_at) || a.school.localeCompare(b.school) || ROLE_ORDER(a) - ROLE_ORDER(b))
  const done = withMeta.filter(i => i.sent).sort((a, b) => b.sent!.drafted_at.localeCompare(a.sent!.drafted_at))
  return NextResponse.json({ todo, done, needsMigration }, { headers: { 'Cache-Control': 'private, no-store' } })
}

// School Contacts (Kyle 2026-12-11, Admin Settings, universal: boys, girls, youth later). Step 1 of the School Partner
// Program (docs/plans/school_partner_program.md): "list out every school with an active program - add a combined slot
// for schools that are combined - list the coach as the coach for both schools, but i want to reach out to each school
// ad as well". One row per NJ school with an active program on either side this season. A co-op's member school (its
// program inactive this season, merged into the co-op's school) is listed with a combined slot that shows the co-op's
// coach; its own AD stays its own.
import type { SupabaseClient } from '@supabase/supabase-js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>
export type Program = 'M' | 'F'          // 'Y' (youth) is reserved in school_program_partners for later
export const PROGRAMS: Program[] = ['M', 'F']
export type Source = 'ai' | 'staff' | 'confirmed'

export type ProgramSlot = {
  /** own: the school's own program; coop: the school carries a co-op; member: the school wrestles in another school's co-op */
  kind: 'own' | 'coop' | 'member'
  coachSchoolId: number           // whose coach this is (the co-op's school for a member)
  coopName: string | null         // the co-op's name this season (coop and member)
  partners: string[]              // the other schools in the co-op (from the inactive marks)
  coach: string | null
  coachEmail: string | null
  media: boolean
  whizzer: boolean                // the program has a Mat Whizzer school account
  social: boolean                 // the coach was contacted on social media (Kyle 2026-12-12); a co-op's is the co-op's
  socialAt: string | null
  partner: boolean                // a partner program (logged in, or sent match data by email); a co-op's is the co-op's
  partnerVia: 'login' | 'email' | null
  partnerSince: string | null
}
export type ContactRow = {
  id: number
  name: string
  county: string | null
  address: string | null
  street: string | null
  town: string | null
  zip: string | null
  adName: string | null
  adEmail: string | null
  adPhone: string | null
  programs: Partial<Record<Program, ProgramSlot>>
  sources: Record<string, Source>
}

const SIDE: Record<Program, 'boys' | 'girls'> = { M: 'boys', F: 'girls' }

/** "30 Robert H. Harp Drive, Livingston, NJ 07039" → its parts (null when it doesn't read that way) */
export function splitAddress(a: string | null | undefined): { street: string; town: string; zip: string } | null {
  const m = /^\s*[:,]?\s*(.+?),\s*([^,]+?),?\s*(?:NJ|New Jersey)\.?\s*(\d{5})(?:-\d{4})?\.?\s*$/.exec(a ?? '')
  return m ? { street: m[1].trim(), town: m[2].trim(), zip: m[3] } : null
}
export const joinAddress = (street: string | null, town: string | null, zip: string | null) =>
  [street, town, [zip ? 'NJ' : null, zip].filter(Boolean).join(' ')].filter(Boolean).join(', ') || null

export async function loadSchoolContacts(db: Db, seasonId: number): Promise<{ rows: ContactRow[]; needsMigration: boolean; needsSocial: boolean }> {
  let needsMigration = false
  let needsSocial = false   // before docs/migrations/20261212_school_contacts_social.sql
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let schoolsRes: { data: any[] | null; error: { message: string } | null } = await db.from('schools').select('id, display_name, county, address, addr_street, addr_town, addr_zip, ad_name, ad_email, ad_phone').eq('is_nj', true)
  if (schoolsRes.error) {   // before docs/migrations/20261211_school_contacts_address_whizzer.sql
    needsMigration = true
    schoolsRes = await db.from('schools').select('id, display_name, county, address, ad_name, ad_email, ad_phone').eq('is_nj', true)
  }
  if (schoolsRes.error) throw new Error(schoolsRes.error.message)
  const schools = new Map((schoolsRes.data ?? []).map(s => [s.id as number, s]))

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let partnersRes: { data: any[] | null; error: { message: string } | null } = await db.from('school_program_partners').select('school_id, program, media_contact, whizzer_account, partner, partner_via, partner_since, social_contacted, social_at')
  if (partnersRes.error) { needsSocial = true; partnersRes = await db.from('school_program_partners').select('school_id, program, media_contact, whizzer_account, partner, partner_via, partner_since') }
  if (partnersRes.error) partnersRes = await db.from('school_program_partners').select('school_id, program, media_contact, whizzer_account')
  if (partnersRes.error) partnersRes = await db.from('school_program_partners').select('school_id, program, media_contact')
  const sourcesRes = await db.from('school_contact_sources').select('school_id, field, source')
  if (partnersRes.error || sourcesRes.error) needsMigration = true
  const media = new Set((partnersRes.data ?? []).filter(p => p.media_contact).map(p => `${p.school_id}:${p.program}`))
  const whizzer = new Set((partnersRes.data ?? []).filter(p => p.whizzer_account).map(p => `${p.school_id}:${p.program}`))
  const partner = new Map((partnersRes.data ?? []).filter(p => p.partner).map(p => [`${p.school_id}:${p.program}`, { via: p.partner_via ?? null, since: p.partner_since ?? null }]))
  const social = new Map((partnersRes.data ?? []).filter(p => p.social_contacted).map(p => [`${p.school_id}:${p.program}`, (p.social_at ?? null) as string | null]))
  const socialOf = (k: string) => ({ social: social.has(k), socialAt: social.get(k) ?? null })
  const partnerOf = (k: string) => { const x = partner.get(k); return { partner: !!x, partnerVia: x?.via ?? null, partnerSince: x?.since ?? null } }
  const sources = new Map<number, Record<string, Source>>()
  for (const s of sourcesRes.data ?? []) {
    const m = sources.get(s.school_id) ?? {}
    m[s.field] = s.source as Source
    sources.set(s.school_id, m)
  }

  const rows = new Map<number, ContactRow>()
  const rowFor = (id: number): ContactRow | null => {
    const s = schools.get(id)
    if (!s) return null      // not an NJ school
    let r = rows.get(id)
    if (!r) {
      // the three parts once filled; before that, the full line split
      const parts = s.addr_street || s.addr_town || s.addr_zip ? { street: s.addr_street, town: s.addr_town, zip: s.addr_zip } : splitAddress(s.address)
      r = { id, name: s.display_name, county: s.county ?? null, address: s.address ?? null,
        street: parts?.street ?? (s.address && !parts ? s.address : null), town: parts?.town ?? null, zip: parts?.zip ?? null, adName: s.ad_name ?? null,
        adEmail: s.ad_email ?? null, adPhone: (s as { ad_phone?: string | null }).ad_phone ?? null, programs: {}, sources: sources.get(id) ?? {} }
      rows.set(id, r)
    }
    return r
  }

  for (const p of PROGRAMS) {
    const side = SIDE[p]
    const [list, inactive, coaches] = await Promise.all([
      db.from(`${side}_schools`).select('school_id, display_name, is_combined'),
      db.from('inactive_school_seasons').select('school_id, merged_into_school_id').eq('season_id', seasonId).eq('gender', p),
      db.from(`${side}_coaches`).select('school_id, name, email').eq('season_id', seasonId).eq('is_active', true),
    ])
    for (const r of [list, inactive, coaches]) if (r.error) throw new Error(r.error.message)
    const off = new Map((inactive.data ?? []).map(r => [r.school_id as number, r.merged_into_school_id as number | null]))
    const coach = new Map((coaches.data ?? []).map(c => [c.school_id as number, c]))
    const progName = new Map((list.data ?? []).map(l => [l.school_id as number, l.display_name as string]))
    const members = new Map<number, number[]>()
    for (const [sid, into] of off) if (into != null) members.set(into, [...(members.get(into) ?? []), sid])
    const nameOf = (id: number) => schools.get(id)?.display_name ?? progName.get(id) ?? `#${id}`

    for (const l of list.data ?? []) {
      const id = l.school_id as number
      if (off.has(id)) continue      // inactive this season (members are added below, from their co-op)
      const row = rowFor(id)
      if (!row) continue
      const mem = members.get(id) ?? []
      const c = coach.get(id)
      row.programs[p] = {
        kind: l.is_combined || mem.length ? 'coop' : 'own', coachSchoolId: id,
        coopName: l.is_combined || mem.length ? l.display_name : null, partners: mem.map(nameOf),
        coach: c?.name ?? null, coachEmail: c?.email ?? null, media: media.has(`${id}:${p}`), whizzer: whizzer.has(`${id}:${p}`), ...socialOf(`${id}:${p}`), ...partnerOf(`${id}:${p}`),
      }
      // each member school: the co-op's coach, its own AD
      for (const m of mem) {
        const mr = rowFor(m)
        if (!mr) continue
        mr.programs[p] = {
          kind: 'member', coachSchoolId: id, coopName: l.display_name,
          partners: [nameOf(id), ...mem.filter(x => x !== m).map(nameOf)],
          coach: c?.name ?? null, coachEmail: c?.email ?? null, media: media.has(`${m}:${p}`), whizzer: whizzer.has(`${m}:${p}`), ...socialOf(`${id}:${p}`), ...partnerOf(`${id}:${p}`),
        }
      }
    }
  }
  return { rows: [...rows.values()].sort((a, b) => a.name.localeCompare(b.name)), needsMigration, needsSocial }
}

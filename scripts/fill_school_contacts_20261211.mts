// School Contacts AI pull (Kyle 2026-12-11: "go ahead and add the data you have for the stuff we are missing").
// Fills EMPTY values only, from docs/migrations/backups/20261211_school_contacts_ai_pull.json:
//   - AD name + AD phone: NJSIAA Member Information directory (njsiaa.org/schools/member-information)
//   - AD email, coach emails: found on the school's own website (matched by last name)
//   - address: NJSIAA's, only where ours is missing or doesn't read as "street, town, NJ 12345" (truncated zips etc.)
// Every value written is marked 'ai' in school_contact_sources with where it came from. The values replaced (all
// empty, or the broken addresses) are saved first to docs/migrations/backups/20261211_school_contacts_fill_before.json.
// Usage: npx tsx scripts/fill_school_contacts_20261211.mts [--apply]   (dry run without --apply)
import { createClient } from '@supabase/supabase-js'
import { readFileSync, writeFileSync } from 'fs'

const APPLY = process.argv.includes('--apply')
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
type Pull = { id: number; school: string; slug: string | null; ad: string | null; ad_phone: string | null; nj_address: string | null
  address_ok: boolean; our_address: string | null; ad_email: string | null; website: string | null; coach_email: Record<'M' | 'F', string> }
const pull: Pull[] = JSON.parse(readFileSync('docs/migrations/backups/20261211_school_contacts_ai_pull.json', 'utf8'))
const SEASON = 2027
const NJ = (slug: string | null) => slug ? `https://www.njsiaa.org${slug}` : 'https://www.njsiaa.org/schools/member-information'

const ids = pull.map(p => p.id)
const { data: schools, error } = await db.from('schools').select('id, display_name, address, ad_name, ad_email, ad_phone').in('id', ids)
if (error) throw error
const S = new Map(schools!.map(s => [s.id as number, s]))
const coaches: Record<'M' | 'F', Map<number, { id: number; email: string | null; name: string }>> = { M: new Map(), F: new Map() }
for (const g of ['M', 'F'] as const) {
  const { data } = await db.from(g === 'M' ? 'boys_coaches' : 'girls_coaches').select('id, school_id, name, email').eq('season_id', SEASON).eq('is_active', true).in('school_id', ids)
  for (const c of data ?? []) coaches[g].set(c.school_id, c)
}

const schoolUpd = new Map<number, Record<string, string>>()
const coachUpd: { g: 'M' | 'F'; id: number; school_id: number; email: string }[] = []
const sources: { school_id: number; field: string; source: 'ai'; source_url: string; updated_by: string }[] = []
const before: unknown[] = []
const count: Record<string, number> = {}
const put = (id: number, col: string, val: string, field: string, url: string) => {
  schoolUpd.set(id, { ...(schoolUpd.get(id) ?? {}), [col]: val })
  sources.push({ school_id: id, field, source: 'ai', source_url: url, updated_by: 'AI pull 2026-12-11' })
  count[field] = (count[field] ?? 0) + 1
}
for (const p of pull) {
  const s = S.get(p.id)
  if (!s) continue
  if (!s.ad_name && p.ad) put(p.id, 'ad_name', p.ad, 'ad_name', NJ(p.slug))
  if (!s.ad_phone && p.ad_phone) put(p.id, 'ad_phone', p.ad_phone, 'ad_phone', NJ(p.slug))
  if (!s.ad_email && p.ad_email) put(p.id, 'ad_email', p.ad_email, 'ad_email', p.website ?? '')
  if (p.nj_address && (!s.address || !p.address_ok)) {
    put(p.id, 'address', p.nj_address, 'street', NJ(p.slug))
    sources.push({ school_id: p.id, field: 'town', source: 'ai', source_url: NJ(p.slug), updated_by: 'AI pull 2026-12-11' })
    sources.push({ school_id: p.id, field: 'zip', source: 'ai', source_url: NJ(p.slug), updated_by: 'AI pull 2026-12-11' })
  }
  if (schoolUpd.has(p.id)) before.push({ table: 'schools', id: p.id, address: s.address, ad_name: s.ad_name, ad_email: s.ad_email, ad_phone: s.ad_phone })
  for (const g of ['M', 'F'] as const) {
    const c = coaches[g].get(p.id)
    const e = p.coach_email[g]
    if (c && !c.email && e) {
      coachUpd.push({ g, id: c.id, school_id: p.id, email: e })
      sources.push({ school_id: p.id, field: `coach_email_${g}`, source: 'ai', source_url: p.website ?? '', updated_by: 'AI pull 2026-12-11' })
      before.push({ table: g === 'M' ? 'boys_coaches' : 'girls_coaches', id: c.id, email: c.email })
      count[`coach_email_${g}`] = (count[`coach_email_${g}`] ?? 0) + 1
    }
  }
}
console.log('to fill:', count, '| schools touched', schoolUpd.size, '| coach rows', coachUpd.length, '| source marks', sources.length)
if (!APPLY) { console.log('dry run — add --apply'); process.exit(0) }

writeFileSync('docs/migrations/backups/20261211_school_contacts_fill_before.json', JSON.stringify(before, null, 1))
let bad = 0
for (const [id, upd] of schoolUpd) { const { error } = await db.from('schools').update(upd).eq('id', id); if (error) { bad++; console.error(id, error.message) } }
for (const c of coachUpd) { const { error } = await db.from(c.g === 'M' ? 'boys_coaches' : 'girls_coaches').update({ email: c.email }).eq('id', c.id); if (error) { bad++; console.error(c, error.message) } }
for (let i = 0; i < sources.length; i += 500) {
  const { error } = await db.from('school_contact_sources').upsert(sources.slice(i, i + 500).map(s => ({ ...s, updated_at: new Date().toISOString() })), { onConflict: 'school_id,field' })
  if (error) { bad++; console.error('sources', error.message) }
}
console.log(bad ? `${bad} errors` : 'applied, no errors')

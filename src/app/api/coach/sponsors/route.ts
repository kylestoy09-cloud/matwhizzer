// School Profile → Sponsor Banners (Kyle 2026-12-15): a school program's own sponsors. They go live at once (Kyle:
// "i trust the schools"). The split (how many turns schools get) is Mat Whizzer's and can't be changed here.
//   GET  ?school_id&program → { banners (with times shown + clicks), waived: [page], split, both, previewMeet }
//   POST form { school_id, program, name, side (program or 'B' with both programs), link, pages, file, file_phone? }
//   PUT  json { school_id, program, id, name?, link?, pages?, side?, active? }  ·  or { waive: page, on }
//   DELETE ?school_id&program&id
import { NextRequest, NextResponse } from 'next/server'
import { requireCoach } from '@/lib/auth/coachAccess'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { NEEDS_SPONSOR_TABLES, bannerTotals, cleanLink, noSponsorTables, splitFor, uploadBannerImage, type BannerRow } from '@/lib/sponsors'
import { isSponsorPage, SPONSOR_PAGES } from '@/lib/sponsorPages'

export const dynamic = 'force-dynamic'
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status })
const pages = (v: unknown) => [...new Set((Array.isArray(v) ? v : String(v ?? '').split(',')).map(x => String(x).trim()).filter(k => isSponsorPage(k) && SPONSOR_PAGES.find(p => p.key === k)!.pool))]
const MAX = 60

async function gate(schoolRaw: unknown, programRaw: unknown) {
  const schoolId = Number(schoolRaw), program = programRaw === 'F' ? 'F' as const : programRaw === 'M' ? 'M' as const : null
  const c = Number.isInteger(schoolId) && program ? await requireCoach(schoolId, program) : null
  if (!c || !program) return null
  const both = c.isAdmin || (['M', 'F'] as const).every(p => c.access.some(a => a.school_id === schoolId && a.program === p))
  return { c, schoolId, program, both }
}
const sideFor = (v: unknown, program: 'M' | 'F', both: boolean) => (v === 'B' && both ? 'B' : program)

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams
  const g = await gate(q.get('school_id'), q.get('program'))
  if (!g) return bad('Unauthorized', 401)
  const db = createSupabaseAdmin()
  const { data, error } = await db.from('sponsor_banners').select('*').eq('owner', 'school').eq('school_id', g.schoolId).in('side', [g.program, 'B']).order('created_at')
  if (error) return NextResponse.json({ banners: [], waived: [], split: await splitFor(db, 'school'), both: g.both, needsMigration: true })
  const rows = (data ?? []) as BannerRow[]
  const [totals, { data: wv }, split] = await Promise.all([bannerTotals(db, rows.map(r => r.id)), db.from('sponsor_school_waivers').select('page').eq('school_id', g.schoolId).eq('program', g.program), splitFor(db, 'school')])
  // the preview's score card: this team's newest dual
  const { data: meet } = await db.from(g.program === 'F' ? 'dual_meets_girls' : 'dual_meets').select('id').or(`team1_school_id.eq.${g.schoolId},team2_school_id.eq.${g.schoolId}`).order('meet_date', { ascending: false }).limit(1).maybeSingle()
  return NextResponse.json({ previewMeet: meet?.id ?? null, banners: rows.map(r => ({ ...r, ...(totals.get(r.id) ?? { shows: 0, clicks: 0, shows30: 0, clicks30: 0 }) })), waived: (wv ?? []).map(w => w.page), split, both: g.both })
}

export async function POST(req: NextRequest) {
  const f = await req.formData().catch(() => null)
  if (!f) return bad('A form, please')
  const g = await gate(f.get('school_id'), f.get('program'))
  if (!g) return bad('Unauthorized', 401)
  const name = String(f.get('name') ?? '').trim().slice(0, 120)
  if (!name) return bad('The sponsor needs a name')
  const db = createSupabaseAdmin()
  const { count } = await db.from('sponsor_banners').select('id', { count: 'exact', head: true }).eq('owner', 'school').eq('school_id', g.schoolId)
  if ((count ?? 0) >= MAX) return bad(`A school can keep up to ${MAX} banners. Delete one first.`)
  const up = await uploadBannerImage(db, f.get('file') as File | null, `school-${g.schoolId}`)
  if (up.error) return bad(up.error)
  const phone = f.get('file_phone') as File | null
  const up2 = phone && typeof phone !== 'string' && phone.size ? await uploadBannerImage(db, phone, `school-${g.schoolId}`) : {}
  if (up2.error) return bad(`Phone image: ${up2.error}`)
  const { data, error } = await db.from('sponsor_banners').insert({ owner: 'school', school_id: g.schoolId, side: sideFor(f.get('side'), g.program, g.both), sponsor_name: name, image_url: up.url, image_phone_url: up2.url ?? null, link_url: cleanLink(f.get('link')), pages: pages(f.get('pages')), updated_by: g.c.email ?? g.c.userId }).select('id').single()
  if (error) return bad(noSponsorTables(error.message) ? NEEDS_SPONSOR_TABLES : error.message, 500)
  return NextResponse.json({ ok: true, id: data.id })
}

export async function PUT(req: NextRequest) {
  const b = await req.json().catch(() => ({})) as Record<string, unknown>
  const g = await gate(b.school_id, b.program)
  if (!g) return bad('Unauthorized', 401)
  const db = createSupabaseAdmin()
  if (typeof b.waive === 'string') {
    if (!isSponsorPage(b.waive)) return bad('Unknown page')
    const key = { school_id: g.schoolId, program: g.program, page: b.waive }
    const { error } = b.on ? await db.from('sponsor_school_waivers').upsert({ ...key, created_by: g.c.email ?? g.c.userId }, { onConflict: 'school_id,program,page' }) : await db.from('sponsor_school_waivers').delete().match(key)
    return error ? bad(error.message, 500) : NextResponse.json({ ok: true })
  }
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString(), updated_by: g.c.email ?? g.c.userId }
  if (typeof b.name === 'string' && b.name.trim()) patch.sponsor_name = b.name.trim().slice(0, 120)
  if ('link' in b) patch.link_url = cleanLink(b.link)
  if ('pages' in b) patch.pages = pages(b.pages)
  if ('side' in b) patch.side = sideFor(b.side, g.program, g.both)
  if (typeof b.active === 'boolean') patch.active = b.active
  const { data, error } = await db.from('sponsor_banners').update(patch).eq('id', String(b.id)).eq('owner', 'school').eq('school_id', g.schoolId).in('side', [g.program, 'B']).select('id')
  if (error) return bad(error.message, 500)
  return data?.length ? NextResponse.json({ ok: true }) : bad('No such banner', 404)
}

export async function DELETE(req: NextRequest) {
  const q = req.nextUrl.searchParams
  const g = await gate(q.get('school_id'), q.get('program'))
  if (!g) return bad('Unauthorized', 401)
  const { error } = await createSupabaseAdmin().from('sponsor_banners').delete().eq('id', q.get('id') ?? '').eq('owner', 'school').eq('school_id', g.schoolId).in('side', [g.program, 'B'])
  return error ? bad(error.message, 500) : NextResponse.json({ ok: true })
}

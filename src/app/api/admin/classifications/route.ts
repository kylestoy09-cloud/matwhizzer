// The NJSIAA group classifications import (Kyle 2026-12-04). Admin only. src/lib/classifications/
//   POST { gender, action: 'preview', rows: ClassRow[] }  → each row matched to our school, with its current group
//   POST { gender, action: 'apply', seasons: [2027, 2028], rows: [{ school_id, section, classification, enrollment, listed_as }], source }
//        → last season's groups kept (school_classifications), each season's row saved, schools.section / classification set
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getWorkingSeason } from '@/lib/season-context'
import { matchClassificationName } from '@/lib/classifications/match'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const b = await req.json().catch(() => ({}))
  const g: 'M' | 'F' = b.gender === 'F' ? 'F' : 'M'
  const db = createSupabaseAdmin()
  const season = await getWorkingSeason(g)
  const { data: s } = await db.from('seasons').select('id').eq('year_label', season.label).maybeSingle()
  const seasonId = s?.id as number
  if (b.action === 'preview') {
    const rows = (Array.isArray(b.rows) ? b.rows : []) as { section: string; classification: string; name: string; enrollment: number | null }[]
    const out = []
    for (const r of rows) out.push({ ...r, match: await matchClassificationName(r.name, g, seasonId) })
    const ids = [...new Set(out.map(o => o.match.school_id).filter((x): x is number => x != null))]
    const { data: sch } = ids.length ? await db.from('schools').select('id, display_name, section, classification').in('id', ids) : { data: [] }
    const cur = new Map((sch ?? []).map(x => [x.id as number, x]))
    return NextResponse.json({ seasonId, rows: out.map(o => ({ ...o, current: o.match.school_id ? cur.get(o.match.school_id) ?? null : null })) })
  }
  if (b.action === 'apply') {
    const rows = (Array.isArray(b.rows) ? b.rows : []).filter((r: { school_id: unknown }) => Number(r.school_id) > 0) as { school_id: number; section: string; classification: string; enrollment: number | null; listed_as: string }[]
    const seasons = (Array.isArray(b.seasons) ? b.seasons : [seasonId]).map(Number).filter((n: number) => n >= seasonId)
    if (!rows.length || !seasons.length) return NextResponse.json({ error: 'Nothing to apply.' }, { status: 400 })
    // one school, one line: two PDF names on the same school is a matching mistake (Kyle hit the upsert's "cannot affect
    // row a second time" 2026-12-04) — say which, save nothing
    const byId = new Map<number, string[]>()
    for (const r of rows) byId.set(r.school_id, [...(byId.get(r.school_id) ?? []), r.listed_as])
    const twice = [...byId].filter(([, names]) => names.length > 1)
    if (twice.length) {
      const { data: nm } = await db.from('schools').select('id, display_name').in('id', twice.map(([id]) => id))
      const name = new Map((nm ?? []).map(x => [x.id as number, x.display_name as string]))
      return NextResponse.json({ error: `These were matched to the same school — fix one of each, then apply: ${twice.map(([id, names]) => `${name.get(id) ?? id} ← ${names.join(' / ')}`).join(' · ')}` }, { status: 400 })
    }
    const now = new Date().toISOString(), who = user.email ?? null
    // last season's groups first (as the schools carry them now), only where none is on file
    const ids = rows.map(r => r.school_id)
    const { data: sch } = await db.from('schools').select('id, section, classification').in('id', ids)
    const { data: have } = await db.from('school_classifications').select('school_id').eq('gender', g).eq('season_id', seasonId - 1).in('school_id', ids)
    if (have === null) return NextResponse.json({ error: 'Run docs/migrations/20261204_school_classifications.sql first' }, { status: 400 })
    const had = new Set((have ?? []).map(h => h.school_id))
    const prev = (sch ?? []).filter(x => x.section && x.classification && !had.has(x.id)).map(x => ({ gender: g, season_id: seasonId - 1, school_id: x.id, section: x.section, classification: x.classification, source: `before the ${season.label} import`, created_by: who, created_at: now }))
    if (prev.length) { const e = (await db.from('school_classifications').insert(prev)).error; if (e) return NextResponse.json({ error: e.message }, { status: 500 }) }
    const up = seasons.flatMap((sid: number) => rows.map(r => ({ gender: g, season_id: sid, school_id: r.school_id, section: r.section, classification: r.classification, enrollment: r.enrollment, listed_as: r.listed_as, source: String(b.source ?? 'NJSIAA classifications PDF'), created_by: who, created_at: now })))
    const e1 = (await db.from('school_classifications').upsert(up, { onConflict: 'gender,season_id,school_id' })).error
    if (e1) return NextResponse.json({ error: e1.message }, { status: 500 })
    // the current values the site reads (boys: schools.section / classification)
    let changed = 0
    if (g === 'M') for (const r of rows) {
      const c = (sch ?? []).find(x => x.id === r.school_id)
      if (c && c.section === r.section && c.classification === r.classification) continue
      const e = (await db.from('schools').update({ section: r.section, classification: r.classification }).eq('id', r.school_id)).error
      if (e) return NextResponse.json({ error: e.message, changed }, { status: 500 })
      changed++
    }
    await logAdmin(db, { admin_email: who, action: 'classifications_import', entity_type: 'school_classifications', entity_id: null, details: { gender: g, seasons, schools: rows.length, changed, kept_previous: prev.length } })
    return NextResponse.json({ saved: rows.length, seasons, changed, kept_previous: prev.length })
  }
  return NextResponse.json({ error: 'unknown action' }, { status: 400 })
}

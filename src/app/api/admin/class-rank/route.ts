// Preseason class rankings, first draft (Kyle 2026-12-05, for the 7 Things preseason article mock): the top 7 by WRR
// this season for a grade (Fr / So / Jr / Sr) at a weight, or pound-for-pound (weight 0). A freshman row carries his
// best result in 2026 (Kyle 2026-12-05; the freshman starting points' results). Admin only. Not a ranking tool yet: no saved order.
//   GET ?gender=M|F&grade=Fr&weight=0
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getWorkingSeason } from '@/lib/season-context'
import { qualifiedFreshmen } from '@/lib/freshmanStart'

export const dynamic = 'force-dynamic'
export const maxDuration = 60
const GRADES = ['Fr', 'So', 'Jr', 'Sr']

export async function GET(req: NextRequest) {
  if (!await getAdminUser()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const sp = req.nextUrl.searchParams
  const g = sp.get('gender') === 'F' ? 'F' : 'M'
  const grade = sp.get('grade') ?? ''
  const weight = Number(sp.get('weight')) || 0
  if (!GRADES.includes(grade)) return NextResponse.json({ error: 'grade must be Fr, So, Jr or Sr' }, { status: 400 })
  const db = createSupabaseAdmin()
  const season = await getWorkingSeason(g)
  // this season's ratings (at the weight), best first, then keep the grade
  const rated: { wrestler_id: string; school_id: number | null; hammer_score: number; weight_class: string | null }[] = []
  for (let from = 0; ; from += 1000) {
    let q = db.from('wrestler_hammer_scores').select('wrestler_id, school_id, hammer_score, weight_class').eq('season', season.label).eq('gender', g)
    if (weight) q = q.eq('weight_class', String(weight))
    const { data, error } = await q.order('hammer_score', { ascending: false }).order('wrestler_id').range(from, from + 999)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    rated.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  const out: { wrestler_id: string; name: string; school: string; wrr: number; weight: string | null; best_result?: string | null }[] = []
  for (let i = 0; i < rated.length && out.length < 7; i += 300) {
    const chunk = rated.slice(i, i + 300)
    const { data: ws } = await db.from('wrestlers').select('id, first_name, last_name, suffix, grade').in('id', chunk.map(r => r.wrestler_id))
    const w = new Map((ws ?? []).map(x => [x.id as string, x]))
    for (const r of chunk) {
      const p = w.get(r.wrestler_id)
      if (p?.grade !== grade || out.length >= 7) continue
      out.push({ wrestler_id: r.wrestler_id, name: [p.first_name, p.last_name, p.suffix].filter(Boolean).join(' '), school: String(r.school_id ?? ''), wrr: Number(r.hammer_score), weight: r.weight_class })
    }
  }
  const sIds = [...new Set(out.map(o => Number(o.school)).filter(Boolean))]
  const { data: sch } = sIds.length ? await db.from('schools').select('id, display_name').in('id', sIds) : { data: [] }
  const nm = new Map((sch ?? []).map(s => [String(s.id), s.display_name as string]))
  for (const o of out) o.school = nm.get(o.school) ?? ''
  if (grade === 'Fr') {
    const fr = new Map((await qualifiedFreshmen(g, db)).rows.filter(r => r.wrestler_id).map(r => [r.wrestler_id!, r.best_2026]))
    for (const o of out) o.best_result = fr.get(o.wrestler_id) ?? null
  }
  return NextResponse.json({ grade, weight, rows: out })
}

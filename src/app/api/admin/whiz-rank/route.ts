// Whiz Rank (admin, per side; Kyle 2026-11-17). src/lib/whizRank.ts has the rules.
// GET ?gender&season                       the season's ranking weeks with how many weight/sections are submitted
// GET ?gender&week&weight&section          one board (weight 0 = P4P; section 'State' = the State board) (top 25 + everyone else rated there, with WRR, finishes, off-season)
// GET ?gender&week&wrestler                a row's drop-down: record for the week + recent bouts against expectation
// POST  { gender, week, weight, section, order }        save the order (wrestler ids, top 25)
// PATCH { gender, week, weight, section, submitted }    submit (lock) or reopen; the week is ready when all are in
// PATCH { gender, week, all: 'weight'|'section'|'level', weight|section, level? }   submit many boards: a weight (in a
//       level), a list, or a whole level ('main' = State + sections, 'regions', 'districts')
import { wrestlerModel, predictOrder } from '@/lib/rankPredict'
import { revalidateTag } from 'next/cache'
import { whizWeekReport } from '@/lib/whizWeekReport'
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { saveWhizOrder, setSubmitted, submitAll, whizBoard, whizWeeks, wrestlerMatches, whizLists, listOf, WHIZ_STAGES, type Side } from '@/lib/whizRank'
import { transferSeasons } from '@/lib/transfers'

export const dynamic = 'force-dynamic'
export const maxDuration = 300   // submit all: up to 15 boards, each built if it was never saved
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
const side = (g: unknown): Side | null => (g === 'M' || g === 'F' ? g : null)

export async function GET(req: NextRequest) {
  if (!(await getAdminUser())) return bad('Forbidden', 403)
  const p = req.nextUrl.searchParams
  const g = side(p.get('gender'))
  if (!g) return bad('gender must be M or F')
  const db = createSupabaseAdmin()
  try {
    const week = Number(p.get('week'))
    if (week && p.get('wrestler')) return NextResponse.json(await wrestlerMatches(db, g, week, p.get('wrestler')!))
    if (week && p.get('weight') != null && p.get('section')) {
      const b = await whizBoard(db, g, week, Number(p.get('weight')), p.get('section')!)
      // the week at a glance: grades, weight arrows, triangles, WRR circles (src/lib/whizWeekReport.ts)
      // judged against the State board at the weight (a section / region / district board reads it for that)
      const ref = b.section === 'State' ? undefined : (await whizBoard(db, g, week, b.weight, 'State')).rows.map(r => r.wrestler_id)
      const report = await whizWeekReport(db, g, b.week, b.rows.map(r => ({ wrestler_id: r.wrestler_id, wrr: r.wrr })), ref)
      // the prediction: learned from the season's finished weeks (src/lib/rankPredict.ts)
      const model = await wrestlerModel(g, b.week.season_id, b.week.week_number).catch(() => null)
      const pred = model ? Object.fromEntries(predictOrder(b.rows.map(r => ({ id: r.wrestler_id, wrr: r.wrr, grade: report[r.wrestler_id]?.grade ?? null })), model)) : null
      return NextResponse.json({ ...b, report, predict: { pred, weeks: model?.pairs ?? 0, accuracy: model?.accuracy ?? [] } })
    }
    const seasonId = Number(p.get('season')) || (await transferSeasons(db, g)).find(s => s.open)?.id
    if (!seasonId) return bad('No open season')
    const weeks = await whizWeeks(db, g, seasonId)
    const { data: comp } = await db.from('individual_ranking_completion').select('week_id, weight_class, stage, stage_entity').eq('gender', g).in('stage', WHIZ_STAGES).in('week_id', weeks.map(w => w.id)).limit(20000)
    const { data: notes } = await db.from('whiz_rank_notices').select('week_id, weight_class, section').eq('gender', g).in('week_id', weeks.map(w => w.id))   // missing table → none
    return NextResponse.json({
      season: seasonId, ...whizLists(g),   // State + sections; P4P (0) + weights (Kyle 2026-12-05)
      weeks: weeks.map(w => ({ ...w, submitted: (comp ?? []).filter(c => c.week_id === w.id).map(c => `${c.weight_class}|${listOf(c.stage, c.stage_entity)}`), notices: [...new Set((notes ?? []).filter(n => n.week_id === w.id).map(n => `${n.weight_class}|${n.section}`))] })),
    })
  } catch (e) {
    return bad(e instanceof Error ? e.message : String(e), 500)
  }
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return bad('Forbidden', 403)
  const b = await req.json().catch(() => ({}))
  const g = side(b.gender)
  if (!g || !b.week || b.weight == null || !b.section || !Array.isArray(b.order)) return bad('gender, week, weight, section and order required')
  try {
    await saveWhizOrder(createSupabaseAdmin(), g, Number(b.week), Number(b.weight), String(b.section), b.order.map(String))
    revalidateTag(`rp-w-${g}-${Number(b.week)}`, { expire: 0 })   // the predictions relearn the weeks this save touches
    return NextResponse.json({ ok: true })
  } catch (e) {
    return bad(e instanceof Error ? e.message : String(e))
  }
}

export async function PATCH(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return bad('Forbidden', 403)
  const b = await req.json().catch(() => ({}))
  const g = side(b.gender)
  // submit all (Kyle 2026-12-05): { all: 'weight', weight } or { all: 'section', section }
  if (g && b.week && b.all) {
    try {
      const level = ['main', 'regions', 'districts'].includes(b.level) ? b.level as 'main' | 'regions' | 'districts' : undefined
      return NextResponse.json(await submitAll(createSupabaseAdmin(), g, Number(b.week), b.all === 'weight' ? { weight: Number(b.weight), level } : b.all === 'level' ? { level } : { section: String(b.section ?? '') }, user.email ?? ''))
    } catch (e) {
      return bad(e instanceof Error ? e.message : String(e))
    }
  }
  if (!g || !b.week || b.weight == null || !b.section) return bad('gender, week, weight and section required')
  try {
    return NextResponse.json(await setSubmitted(createSupabaseAdmin(), g, Number(b.week), Number(b.weight), String(b.section), b.submitted !== false, user.email ?? ''))
  } catch (e) {
    return bad(e instanceof Error ? e.message : String(e))
  }
}

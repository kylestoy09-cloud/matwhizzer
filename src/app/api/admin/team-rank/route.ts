// Team rankings (Kyle 2026-12-05). Admin only. src/lib/teamRank.ts
//   GET  ?gender=M|F                     → the ranking weeks (week 1 = the preseason edition) and the lists
//   GET  ?gender=M|F&week=<id>&list=State   → that list: schools in order (saved → previous week → team WRR)
//   POST { gender, week, list, order: school_id[] } → saves the top 25
import { teamModel, predictOrder } from '@/lib/rankPredict'
import { revalidateTag } from 'next/cache'
import { teamWeekReport } from '@/lib/teamWeekReport'
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { teamBoard, teamLists, teamPeriods, saveTeamList, TEAM_TOP, teamLineup } from '@/lib/teamRank'
import { logAdmin } from '@/lib/adminLog'
import { refreshTeamList } from '@/lib/rankingsRefresh'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function GET(req: NextRequest) {
  if (!await getAdminUser()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const sp = req.nextUrl.searchParams
  const g = sp.get('gender') === 'F' ? 'F' : 'M'
  const db = createSupabaseAdmin()
  try {
    if (sp.get('list') == null) return NextResponse.json({ ...await teamPeriods(db, g), lists: teamLists(g), top: TEAM_TOP, lineup: teamLineup(g) })
    const b = await teamBoard(db, g, Number(sp.get('week')) || 0, sp.get('list')!)
    // the week at a glance: dual grades and triangles (src/lib/teamWeekReport.ts)
    // judged against the State list's order (a section or group list reads the State board for it)
    const ref = b.list === 'State' ? undefined : (await teamBoard(db, g, b.week_id, 'State')).rows.map(r => r.school_id)
    const report = await teamWeekReport(db, g, b.week_id, b.rows.map(r => r.school_id), ref)
    // the prediction: learned from the season's finished weeks (src/lib/rankPredict.ts)
    const { data: wk } = await db.from('individual_ranking_weeks').select('season_id, week_number').eq('id', b.week_id).maybeSingle()
    const model = wk ? await teamModel(g, wk.season_id, wk.week_number).catch(() => null) : null
    const pred = model ? Object.fromEntries(predictOrder(b.rows.map(r => ({ id: String(r.school_id), wrr: r.team_wrr, grade: report[r.school_id]?.grade ?? null })), model)) : null
    return NextResponse.json({ ...b, report, predict: { pred, weeks: model?.pairs ?? 0, accuracy: model?.accuracy ?? [] } })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const b = await req.json().catch(() => ({}))
  const g = b.gender === 'F' ? 'F' : 'M'
  const db = createSupabaseAdmin()
  try {
    const out = await saveTeamList(db, g, Number(b.week) || 0, String(b.list ?? ''), Array.isArray(b.order) ? b.order : [], user.email ?? null)
    refreshTeamList(g, Number(b.week) || 0, String(b.list ?? ''))
    revalidateTag(`rp-t-${g}-${Number(b.week) || 0}`, { expire: 0 })   // the predictions relearn the weeks this save touches
    await logAdmin(db, { admin_email: user.email ?? null, action: 'team_ranking_saved', entity_type: 'team_ranking_lists', entity_id: null, details: { gender: g, week: b.week, list: b.list, order: b.order } })
    return NextResponse.json(out)
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 })
  }
}

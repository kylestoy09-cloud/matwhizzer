// Public rankings (Kyle 2026-12-06): Insight → Rankings and the home page's 7 Things card. src/lib/publicRankings.ts
//   GET ?gender=M|F&mode=meta                                         → published weeks, the lists, the preseason week
//   GET ?gender=M|F&mode=ranks                                        → { school_id: { state, section: { name, rank } } }
//   GET ?gender&mode=preseason&main=conference|county|district|teams|individuals|classes|offseason&wt=0&list=&scope=
//   GET ?gender&mode=season&week=<id>&kind=team|individual&list=State&wt=0
// Only published rankings; CDN-cached 5 minutes.
import { NextRequest, NextResponse } from 'next/server'
import { PUBLIC_CDN_HEADERS } from '@/lib/supabase/public-cached'
import { publishedWeeks, rankingLists, individualList, teamList, groupList, classList, offseasonList, preseasonWeek, teamRanks, type Line } from '@/lib/publicRankings'

export const dynamic = 'force-dynamic'
export const maxDuration = 60
const GRADES = ['Fr', 'So', 'Jr', 'Sr']

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  const g = sp.get('gender') === 'F' ? 'F' : 'M'
  const mode = sp.get('mode')
  const wt = Number(sp.get('wt')) || 0
  const lists = rankingLists(g)
  const ok = (body: unknown) => NextResponse.json(body, { headers: PUBLIC_CDN_HEADERS })
  if (wt && !lists.weights.includes(wt)) return NextResponse.json({ error: 'Unknown weight' }, { status: 400 })
  try {
    if (mode === 'meta') return ok({ weeks: await publishedWeeks(g), lists, preseason: await preseasonWeek(g) })
    // each ranked school's State and section rank, newest published week (the Scores page, Kyle 2026-12-06)
    if (mode === 'ranks') return ok({ ranks: await teamRanks(g) })
    if (mode === 'season') {
      const week = Number(sp.get('week'))
      const list = sp.get('list') ?? 'State'
      const kind = sp.get('kind')
      if (kind === 'team') { if (!lists.team.includes(list)) return NextResponse.json({ error: 'Unknown list' }, { status: 400 }); return ok({ lines: await teamList(g, week, list) }) }
      const all = Object.values(lists.individual).flat()
      if (!all.includes(list)) return NextResponse.json({ error: 'Unknown list' }, { status: 400 })
      return ok({ lines: await individualList(g, week, list, wt) })
    }
    if (mode === 'preseason') {
      const main = sp.get('main'), list = sp.get('list') ?? '', scope = sp.get('scope') ?? 'State'
      let lines: Line[] | null = []
      if (main === 'conference' || main === 'county' || main === 'district' || main === 'region') lines = await groupList(g, main, wt)
      else if (main === 'offseason') lines = await offseasonList(g, wt)
      else if (main === 'classes') {
        if (!GRADES.includes(list) || !['State', ...lists.individual.Section].includes(scope)) return NextResponse.json({ error: 'Unknown list' }, { status: 400 })
        lines = await classList(g, list, scope, wt)
      } else if (main === 'teams' || main === 'individuals') {
        const pw = await preseasonWeek(g)
        if (!pw?.published) return ok({ lines: null, pending: true })
        if (main === 'teams') { if (!lists.preseasonTeams.includes(list)) return NextResponse.json({ error: 'Unknown list' }, { status: 400 }); lines = await teamList(g, pw.id, list) }
        else { if (!['State', ...lists.individual.Section].includes(list)) return NextResponse.json({ error: 'Unknown list' }, { status: 400 }); lines = await individualList(g, pw.id, list, wt) }
      } else return NextResponse.json({ error: 'Unknown tab' }, { status: 400 })
      return ok({ lines })
    }
    return NextResponse.json({ error: 'mode must be meta, preseason or season' }, { status: 400 })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}

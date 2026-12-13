// The home page score ticker (Kyle 2026-12-04): GET ?gender=M|F&filter=all|top25|North I|North II|Central|South[&date=]
// → one day's duals (src/lib/scoreboard.ts). No date = the day Kyle's 3 PM rule opens on. Public, CDN-cached 2 minutes.
import { NextRequest, NextResponse } from 'next/server'
import { FILTERS, scoreboard, type ScoreFilter } from '@/lib/scoreboard'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  const g = sp.get('gender') === 'F' ? 'F' : 'M'
  const f = (FILTERS as readonly string[]).includes(sp.get('filter') ?? '') ? (sp.get('filter') as ScoreFilter) : 'top25'
  const date = sp.get('date')
  // pin: the fan's schools (favorite, then followed) — their duals first, whatever the filter
  const pin = (sp.get('pin') ?? '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, 20)
  return NextResponse.json(await scoreboard(g, f, date && /^\d{4}-\d\d-\d\d$/.test(date) ? date : null, undefined, pin, sp.get('tournaments') === '1'), { headers: { 'Cache-Control': 'public, s-maxage=10, stale-while-revalidate=10' } })   // live scores: a 10-second shared copy (Kyle 2026-12-06)
}

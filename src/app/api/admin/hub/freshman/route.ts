// Middle School Hub · Freshman year (Kyle 2026-12-05): a past freshman class next to its middle school and off-season
// resumes (src/lib/freshmanClass.ts). ?gender=M|F (the side), ?season= (the freshman year: 2026 = 2025-26)
import { NextRequest, NextResponse } from 'next/server'
import { hubAdmin, bad } from '../_auth'
import { freshmanClass } from '@/lib/freshmanClass'
import { freshmanFinishes } from '@/lib/freshmanFinishes'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  const side = sp.get('gender')
  if (side !== 'M' && side !== 'F') return bad('gender must be M or F')
  const a = await hubAdmin('X')
  if (a.error) return a.error
  try {
    // ?view=finishes: the Finishes by weight table (src/lib/freshmanFinishes.ts)
    if (sp.get('view') === 'finishes') return NextResponse.json(await freshmanFinishes(side, a.db))
    return NextResponse.json(await freshmanClass(side, Number(sp.get('season')) || null, a.db))
  } catch (e) {
    return bad((e as Error).message, 500)
  }
}

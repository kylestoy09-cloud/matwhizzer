// The night map's data for the Aesthetic Tool mock (Kyle 2026-12-17): ?gender=M|F&date=YYYY-MM-DD. Admin only while it
// is a mock.
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { nightMap } from '@/lib/nightMap'
import { easternDate } from '@/lib/challenge'

export async function GET(req: NextRequest) {
  if (!(await getAdminUser())) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const sp = req.nextUrl.searchParams
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.get('date') ?? '') ? sp.get('date')! : easternDate()
  try { return NextResponse.json(await nightMap(sp.get('gender') === 'F' ? 'F' : 'M', date)) } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }) }
}

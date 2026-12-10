// 7 Things people (Kyle 2026-12-10): the schools (with mascots) and wrestlers (with rankings, P4P too) named in Daily
// Report lines, for the hub's click-to-tag list under a box. Admins only.
// POST { gender, rows: [{ headers, cells }] } → { schools, wrestlers }   (src/lib/sevenThings.ts peopleFromRows)
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { isAdminUser } from '@/lib/auth/isAdminUser'
import { peopleFromRows } from '@/lib/sevenThings'

export const dynamic = 'force-dynamic'

// GET ?gender&text=… → the same for one name (the hub's hover: every ranking they have, region and district too)
export async function GET(req: NextRequest) {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  if (!user || !(await isAdminUser(user.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const p = req.nextUrl.searchParams
  const g = p.get('gender') === 'F' ? 'F' : p.get('gender') === 'M' ? 'M' : null
  const text = (p.get('text') ?? '').slice(0, 200)
  if (!g || !text.trim()) return NextResponse.json({ error: 'gender and text required' }, { status: 400 })
  try {
    return NextResponse.json(await peopleFromRows(createSupabaseAdmin(), g, [{ headers: [], cells: [text] }], true))
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  if (!user || !(await isAdminUser(user.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const b = await req.json().catch(() => ({}))
  const g = b.gender === 'F' ? 'F' : b.gender === 'M' ? 'M' : null
  if (!g || !Array.isArray(b.rows)) return NextResponse.json({ error: 'gender and rows required' }, { status: 400 })
  const rows = (b.rows as unknown[]).slice(0, 60).map(r => {
    const x = (r ?? {}) as { headers?: unknown; cells?: unknown }
    return { headers: (Array.isArray(x.headers) ? x.headers : []).map(h => String(h).slice(0, 80)), cells: (Array.isArray(x.cells) ? x.cells : []).slice(0, 20).map(c => String(c).slice(0, 200)) }
  })
  try {
    return NextResponse.json(await peopleFromRows(createSupabaseAdmin(), g, rows))
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}

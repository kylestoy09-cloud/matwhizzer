// ─────────────────────────────────────────────────────────────────────────────
// school-wrestlers/route.ts
// The wrestlers to choose from at a school, with their weight classes.
//
// Default: only wrestlers who can still be in school (Kyle 2026-12-16: the import review "gave me the options to put
// long time grads in the lineup - we never let this happen"). That is the matcher's own list (src/lib/matchWrestlers.ts
// wrestlersAtSchool: on a roster this season or last, or with a dual / in-season bout, and not past his graduation
// year), the school's co-op partners included. It used to be everyone who ever had a postseason entry at the school:
// graduates back to 2013, and nobody who had not yet wrestled a postseason.
// ?all=1: that old everyone-ever list, for the tools that edit past seasons (Dual Audit, the in-season bracket editor).
//
// GET /api/admin/school-wrestlers?schoolId=42&gender=M
// Response: { wrestlers: SchoolWrestler[] }
// ─────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createSupabaseServer } from '@/lib/supabase/server'
import { isAdminUser } from '@/lib/auth/isAdminUser'
import { wrestlersAtSchool } from '@/lib/matchWrestlers'

export const dynamic = 'force-dynamic'

type EntryRow = {
  wrestler_id:   string
  wrestlers:     { id: string; first_name: string; last_name: string; suffix: string | null; gender: string | null } | null
  weight_classes: { weight: number } | null
}

export type SchoolWrestler = {
  wrestlerId:  string
  displayName: string
  weights:     number[]   // sorted asc
}

function buildName(w: { first_name: string; last_name: string; suffix: string | null }): string {
  const base = `${w.first_name} ${w.last_name}`
  return w.suffix ? `${base} ${w.suffix}` : base
}

export async function GET(req: NextRequest) {
  const userSupabase = await createSupabaseServer()
  const { data: { user } } = await userSupabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!(await isAdminUser(user.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const schoolId = parseInt(req.nextUrl.searchParams.get('schoolId') ?? '')
  if (isNaN(schoolId)) {
    return NextResponse.json({ error: 'Invalid schoolId' }, { status: 400 })
  }
  const gender: 'M' | 'F' = req.nextUrl.searchParams.get('gender') === 'F' ? 'F' : 'M'

  if (req.nextUrl.searchParams.get('all') !== '1') {
    try {
      const last = (n: string) => n.split(' ').at(-1) ?? ''
      const wrestlers = (await wrestlersAtSchool(schoolId, gender)).map(w => ({ ...w, weights: [...w.weights].sort((a, b) => a - b) }))
        .sort((a, b) => last(a.displayName).localeCompare(last(b.displayName)) || a.displayName.localeCompare(b.displayName))
      return NextResponse.json({ wrestlers })
    } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 }) }
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL  ?? '',
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
  )

  const { data, error } = await supabase
    .from('tournament_entries')
    .select('wrestler_id, wrestlers(id, first_name, last_name, suffix, gender), weight_classes(weight)')
    .eq('school_id', schoolId)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Group by wrestler_id, accumulate weights
  const map = new Map<string, SchoolWrestler>()
  for (const row of (data ?? []) as unknown as EntryRow[]) {
    const w = row.wrestlers
    if (!w) continue
    if (w.gender !== gender) continue
    const weight = row.weight_classes?.weight
    if (weight === undefined) continue

    const existing = map.get(row.wrestler_id)
    if (existing) {
      if (!existing.weights.includes(weight)) existing.weights.push(weight)
    } else {
      map.set(row.wrestler_id, {
        wrestlerId:  w.id,
        displayName: buildName(w),
        weights:     [weight],
      })
    }
  }

  // Sort weights within each wrestler, then sort roster by last name
  const wrestlers = [...map.values()]
    .map(w => ({ ...w, weights: [...w.weights].sort((a, b) => a - b) }))
    .sort((a, b) => {
      const la = a.displayName.split(' ').at(-1) ?? ''
      const lb = b.displayName.split(' ').at(-1) ?? ''
      return la.localeCompare(lb)
    })

  return NextResponse.json({ wrestlers })
}

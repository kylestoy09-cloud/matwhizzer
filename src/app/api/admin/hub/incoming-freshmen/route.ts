// Incoming freshmen (src/lib/incomingFreshmen.ts): ?side=boys|girls, &suggested=1 adds the review's suggested hub
// matches (not confirmed), marked.
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { incomingFreshmen } from '@/lib/incomingFreshmen'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!(await getAdminUser())) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const sp = req.nextUrl.searchParams
  const side = sp.get('side')
  if (side !== 'boys' && side !== 'girls') return NextResponse.json({ error: 'side must be boys or girls' }, { status: 400 })
  try {
    return NextResponse.json(await incomingFreshmen(createSupabaseAdmin(), side, { suggested: sp.get('suggested') === '1' }))
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}

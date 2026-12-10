// 7 Things tags (Kyle 2026-12-09): the cards under each box. Admins only.
// GET ?gender&words=["John","Smith","pinned"]   the best match for a #: { best: { kind, id, name, line, n } | null }
// GET ?gender&q=collings                          the card's search: { wrestlers, schools }
// GET ?gender&rank=school:12 | wrestler:<id>       a locked tag's rankings, for its buttons: { ranks }
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { isAdminUser } from '@/lib/auth/isAdminUser'
import { matchTag, searchTagTargets, tagRanks } from '@/lib/sevenThings'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  if (!user || !(await isAdminUser(user.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const p = req.nextUrl.searchParams
  const g = p.get('gender') === 'F' ? 'F' : p.get('gender') === 'M' ? 'M' : null
  if (!g) return NextResponse.json({ error: 'gender must be M or F' }, { status: 400 })
  const db = createSupabaseAdmin()
  try {
    const rank = p.get('rank')
    if (rank) {
      const [kind, id] = [rank.slice(0, rank.indexOf(':')), rank.slice(rank.indexOf(':') + 1)]
      if ((kind !== 'school' && kind !== 'wrestler') || !id) return NextResponse.json({ error: 'rank must be school:<id> or wrestler:<id>' }, { status: 400 })
      return NextResponse.json({ ranks: await tagRanks(db, g, kind, id) })
    }
    if (p.has('words')) {
      let words: unknown
      try { words = JSON.parse(p.get('words') ?? '') } catch { words = null }
      if (!Array.isArray(words)) return NextResponse.json({ error: 'words must be a list' }, { status: 400 })
      return NextResponse.json({ best: await matchTag(db, g, words.map(w => String(w).slice(0, 40))) })
    }
    return NextResponse.json(await searchTagTargets(db, g, p.get('q') ?? ''))
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}

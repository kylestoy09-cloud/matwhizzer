// Preseason county / conference / region rankings (Kyle 2026-12-04). Admin only. src/lib/groupRank.ts
//   GET  ?gender=M|F                              → which lists are saved, the weights
//   GET  ?gender=M|F&kind=county&weight=0         → that list (0 = overall): saved order, else average WRR
//   POST { gender, kind, weight, order: name[] }  → saves the top 7
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { groupBoard, groupSaved, saveGroupList, GROUP_TOP, type GroupKind } from '@/lib/groupRank'
import { logAdmin } from '@/lib/adminLog'
import { refreshGroupList } from '@/lib/rankingsRefresh'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function GET(req: NextRequest) {
  if (!await getAdminUser()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const sp = req.nextUrl.searchParams
  const g = sp.get('gender') === 'F' ? 'F' : 'M'
  const db = createSupabaseAdmin()
  try {
    if (sp.get('kind') == null) return NextResponse.json({ ...await groupSaved(db, g), top: GROUP_TOP })
    return NextResponse.json(await groupBoard(db, g, sp.get('kind') as GroupKind, Number(sp.get('weight')) || 0))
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
    const out = await saveGroupList(db, g, b.kind as GroupKind, Number(b.weight) || 0, Array.isArray(b.order) ? b.order : [], user.email ?? null)
    refreshGroupList(g, b.kind as GroupKind, Number(b.weight) || 0)   // the public copy rebuilt right after
    await logAdmin(db, { admin_email: user.email ?? null, action: 'preseason_group_ranking_saved', entity_type: 'preseason_group_rankings', entity_id: null, details: { gender: g, kind: b.kind, weight: b.weight, order: b.order } })
    return NextResponse.json(out)
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 })
  }
}

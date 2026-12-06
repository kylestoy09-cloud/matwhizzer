// Class rankings (Kyle 2026-12-05/06): by grade, State and each section, P4P and each weight, top 7. Admin only.
// src/lib/classRank.ts
//   GET  ?gender=M|F                                     → which lists are saved; the sections and weights
//   GET  ?gender=M|F&grade=Fr&scope=State&weight=0       → that list (saved order, else WRR); a freshman's best 2026 result
//   POST { gender, grade, scope, weight, order: wrestler_id[] } → saves the top 7
//   POST { gender, grade, all: true }                     → saves every unsaved list of the grade in WRR order
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { classBoard, classSaved, saveClassList, saveAllClass, CLASS_TOP } from '@/lib/classRank'
import { logAdmin } from '@/lib/adminLog'
import { refreshClassGrade, refreshClassList } from '@/lib/rankingsRefresh'

export const dynamic = 'force-dynamic'
export const maxDuration = 300   // save all: up to 75 lists

export async function GET(req: NextRequest) {
  if (!await getAdminUser()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const sp = req.nextUrl.searchParams
  const g = sp.get('gender') === 'F' ? 'F' : 'M'
  const db = createSupabaseAdmin()
  try {
    if (!sp.get('grade')) return NextResponse.json({ ...await classSaved(db, g), top: CLASS_TOP })
    return NextResponse.json(await classBoard(db, g, sp.get('grade')!, sp.get('scope') ?? 'State', Number(sp.get('weight')) || 0))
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
    // save all (Kyle 2026-12-06): { gender, grade, all: true } saves every unsaved list of the grade in WRR order
    if (b.all) {
      const out = await saveAllClass(db, g, String(b.grade ?? ''), user.email ?? null)
      refreshClassGrade(g, String(b.grade))   // the public copies rebuilt right after
      await logAdmin(db, { admin_email: user.email ?? null, action: 'class_ranking_saved_all', entity_type: 'class_ranking_lists', entity_id: null, details: { gender: g, grade: b.grade, ...out } })
      return NextResponse.json(out)
    }
    const out = await saveClassList(db, g, String(b.grade ?? ''), String(b.scope ?? ''), Number(b.weight) || 0, Array.isArray(b.order) ? b.order : [], user.email ?? null)
    refreshClassList(g, String(b.grade), String(b.scope), Number(b.weight) || 0)
    await logAdmin(db, { admin_email: user.email ?? null, action: 'class_ranking_saved', entity_type: 'class_ranking_lists', entity_id: null, details: { gender: g, grade: b.grade, scope: b.scope, weight: b.weight, order: b.order } })
    return NextResponse.json(out)
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 })
  }
}

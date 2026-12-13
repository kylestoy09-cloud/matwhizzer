// School matches confirmed in the dual import, and a way back (Kyle 2026-12-13: "i matched chatham wrong and can't
// figure out how to unmatch … i need a way to fix that"). A confirmed match is a school_aliases row (notes
// "Confirmed via dual meet import"): the next import reads the name as that school without asking.
//   GET  ?gender=M|F                         → the saved matches, newest first, with the duals saved under each name
//   POST { action: 'unmatch', alias_id }     → forgets the match (the next import asks again); saved duals stay put
//   POST { action: 'move', alias_id, school } → the match and the duals saved under that name go to another school
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'
const NOTE = 'Confirmed via dual meet import'
type Db = ReturnType<typeof createSupabaseAdmin>

/** the duals saved under a name on the school it was matched to: [meet id, which side] */
async function dualsUnder(db: Db, gender: string, alias: string, schoolId: number) {
  const out: { id: string; side: 1 | 2; meet_date: string; other: string | null }[] = []
  for (const side of [1, 2] as const) {
    const { data } = await db.from('dual_meets').select(`id, meet_date, team${side === 1 ? 2 : 1}_school_name_raw`).eq('gender', gender).eq(`team${side}_school_name_raw`, alias).eq(`team${side}_school_id`, schoolId).limit(500)
    for (const d of (data ?? []) as unknown as Record<string, string>[]) out.push({ id: d.id, side, meet_date: d.meet_date, other: d[`team${side === 1 ? 2 : 1}_school_name_raw`] ?? null })
  }
  return out.sort((a, b) => b.meet_date.localeCompare(a.meet_date))
}

export async function GET(req: NextRequest) {
  if (!(await getAdminUser())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const gender = req.nextUrl.searchParams.get('gender') === 'F' ? 'F' : 'M'
  const db = createSupabaseAdmin()
  const { data, error } = await db.from('school_aliases').select('id, alias, school_id, confirmed_at, schools(display_name)').eq('notes', NOTE).order('confirmed_at', { ascending: false }).limit(40)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  const matches = []
  for (const a of data ?? []) {
    const duals = a.school_id != null ? await dualsUnder(db, gender, a.alias as string, a.school_id as number) : []
    matches.push({ id: a.id, name: a.alias, school_id: a.school_id, school: (a as { schools?: { display_name?: string } | null }).schools?.display_name ?? null, at: a.confirmed_at, duals })
  }
  return NextResponse.json({ matches })
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const b = await req.json().catch(() => ({})) as { action?: string; alias_id?: number; school?: string; gender?: string }
  const gender = b.gender === 'F' ? 'F' : 'M'
  const db = createSupabaseAdmin()
  const { data: a } = await db.from('school_aliases').select('*').eq('id', Number(b.alias_id)).eq('notes', NOTE).maybeSingle()
  if (!a) return NextResponse.json({ error: 'That saved match was not found.' }, { status: 404 })

  if (b.action === 'unmatch') {
    const { error } = await db.from('school_aliases').delete().eq('id', a.id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    await logAdmin(db, { admin_email: user.email ?? null, action: 'dual_school_match_removed', entity_type: 'school_aliases', entity_id: String(a.id), details: { row: a } })
    return NextResponse.json({ ok: true })
  }

  if (b.action === 'move') {
    const q = String(b.school ?? '').trim()
    if (!q) return NextResponse.json({ error: 'Type the school to move it to.' }, { status: 400 })
    const { data: found } = /^\d+$/.test(q) ? await db.from('schools').select('id, display_name').eq('id', Number(q)) : await db.from('schools').select('id, display_name').ilike('display_name', q.replace(/[%_]/g, ' '))
    if (!found?.length) {
      const { data: near } = await db.from('schools').select('display_name').ilike('display_name', `%${q.replace(/[%_]/g, ' ')}%`).limit(8)
      return NextResponse.json({ error: `No school is named exactly "${q}".${near?.length ? ` Close: ${near.map(s => s.display_name).join(', ')}.` : ''}` }, { status: 400 })
    }
    if (found.length > 1) return NextResponse.json({ error: `More than one school is named "${q}": use its number (${found.map(s => s.id).join(', ')}).` }, { status: 400 })
    const to = found[0].id as number, from = a.school_id as number
    if (to === from) return NextResponse.json({ error: 'It is already matched to that school.' }, { status: 400 })
    const duals = await dualsUnder(db, gender, a.alias as string, from)
    for (const d of duals) {
      let e = (await db.from('dual_meets').update({ [`team${d.side}_school_id`]: to }).eq('id', d.id)).error
      if (!e) e = (await db.from('dual_meet_matches').update({ school_a_id: to }).eq('dual_meet_id', d.id).eq('school_a_id', from)).error
      if (!e) e = (await db.from('dual_meet_matches').update({ school_b_id: to }).eq('dual_meet_id', d.id).eq('school_b_id', from)).error
      if (e) return NextResponse.json({ error: `Stopped at the ${d.meet_date} dual: ${e.message}` }, { status: 500 })
    }
    const { error } = await db.from('school_aliases').update({ school_id: to }).eq('id', a.id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    await logAdmin(db, { admin_email: user.email ?? null, action: 'dual_school_match_moved', entity_type: 'school_aliases', entity_id: String(a.id), details: { name: a.alias, from, to, duals: duals.map(d => d.id) } })
    return NextResponse.json({ ok: true, moved: duals.length, to: found[0].display_name })
  }
  return NextResponse.json({ error: 'unknown action' }, { status: 400 })
}

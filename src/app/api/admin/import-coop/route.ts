// Combine programs from the dual import (Kyle 2026-12-12: "if a program is combined this season, i need to be able to
// match it to two schools and designate a lead school and then match wrestlers to wrestlers on both schools' roster").
//   POST { gender, seasonId, leadId, partnerIds, name } → makes the co-op for that season and side (src/lib/coops.ts:
//   the lead school carries the co-op's name, each partner is inactive that season and merged into the lead). The
//   import then matches the printed team to the lead school, and the wrestler matcher looks on every member school's
//   roster (src/lib/matchWrestlers.ts). Only the newest season: past seasons' programs are not changed from an import.
//   GET ?gender=&seasonId=&schoolId= → the co-op that school is in that season ({ leadId, members: [{ id, name }] })
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getNewestSeason } from '@/lib/season-context'
import { makeCoop } from '@/lib/coops'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })

export async function GET(req: NextRequest) {
  if (!(await getAdminUser())) return bad('Unauthorized', 401)
  const sp = req.nextUrl.searchParams
  const G = sp.get('gender') === 'F' ? 'F' : 'M'
  const seasonId = Number(sp.get('seasonId')), schoolId = Number(sp.get('schoolId'))
  if (!Number.isInteger(seasonId) || !Number.isInteger(schoolId)) return bad('seasonId and schoolId are required')
  const db = createSupabaseAdmin()
  const { data: own } = await db.from('inactive_school_seasons').select('merged_into_school_id').eq('school_id', schoolId).eq('season_id', seasonId).eq('gender', G).maybeSingle()
  const leadId = (own?.merged_into_school_id as number | null) ?? schoolId
  const { data: parts } = await db.from('inactive_school_seasons').select('school_id').eq('merged_into_school_id', leadId).eq('season_id', seasonId).eq('gender', G)
  const ids = [leadId, ...(parts ?? []).map(p => p.school_id as number)]
  const { data: sch } = await db.from('schools').select('id, display_name').in('id', ids)
  const nm = new Map((sch ?? []).map(s => [s.id as number, s.display_name as string]))
  return NextResponse.json({ leadId, members: ids.map(id => ({ id, name: nm.get(id) ?? `#${id}` })) })
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return bad('Unauthorized', 401)
  const b = await req.json().catch(() => ({})) as { gender?: string; seasonId?: number; leadId?: number; partnerIds?: number[]; name?: string }
  const side = b.gender === 'F' ? 'girls' as const : 'boys' as const
  const seasonId = Number(b.seasonId), leadId = Number(b.leadId)
  const partnerIds = [...new Set((b.partnerIds ?? []).map(Number).filter(p => Number.isInteger(p) && p > 0 && p !== leadId))]
  const name = String(b.name ?? '').trim()
  if (!Number.isInteger(leadId) || leadId <= 0) return bad('Pick the lead school')
  if (!partnerIds.length) return bad('Pick the school it is combined with')
  if (!name) return bad('Name the combined program')
  const newest = await getNewestSeason()
  if (seasonId !== newest.id) return bad(`Programs can only be combined for ${newest.label} from the import. An earlier season is changed in School Review.`)
  const db = createSupabaseAdmin()
  const { data: sch } = await db.from('schools').select('id, display_name, is_nj').in('id', [leadId, ...partnerIds])
  const missing = [leadId, ...partnerIds].filter(id => !(sch ?? []).some(s => s.id === id))
  if (missing.length) return bad(`No such school: ${missing.join(', ')}`)
  const away = (sch ?? []).filter(s => !s.is_nj)
  if (away.length) return bad(`${away.map(s => s.display_name).join(', ')} is not an NJSIAA school`)
  // the lead school carries the program on this side's list
  const { data: listed } = await db.from(`${side}_schools`).select('school_id').eq('school_id', leadId).maybeSingle()
  if (!listed) return bad(`${(sch ?? []).find(s => s.id === leadId)?.display_name} has no ${side} program on the list. Make the other school the lead, or add its ${side} program first.`)
  const err = await makeCoop(db, side, seasonId, leadId, partnerIds, name, user.email ?? null)
  if (err) return bad(err, 500)
  return NextResponse.json({ ok: true, leadId, name })
}

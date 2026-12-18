// Saved social posts (Social Media → Create; docs/migrations/20261218_social_designs.sql). Admin only; every admin sees
// every saved post of the side (one admin level).
//   GET  ?gender             → { designs: [{ id, name, is_template, thumb, updated_by, updated_at }] }
//   GET  ?id                 → { design: { id, name, is_template, design } }
//   POST { gender, id?, name, is_template, design, thumb }  → save (new when no id) → { id }
//   DELETE ?id               → remove one
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { logAdmin } from '@/lib/adminLog'
import { cleanDesign } from '@/lib/socialDesign'

export const dynamic = 'force-dynamic'
const T = 'social_designs'
const NEED = 'Saving is not set up yet: run docs/migrations/20261218_social_designs.sql'
const fail = (m: string, status = 500) => NextResponse.json({ error: /social_designs|schema cache|does not exist/i.test(m) ? NEED : m }, { status })
const uuid = (s: string | null) => (s && /^[0-9a-f-]{36}$/i.test(s) ? s : null)

export async function GET(req: NextRequest) {
  if (!(await getAdminUser())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const db = createSupabaseAdmin(), p = req.nextUrl.searchParams
  const id = uuid(p.get('id'))
  if (id) {
    const { data, error } = await db.from(T).select('id, name, is_template, design').eq('id', id).maybeSingle()
    if (error) return fail(error.message)
    if (!data) return fail('That post is gone', 404)
    return NextResponse.json({ design: { ...data, design: cleanDesign(data.design) } })
  }
  const { data, error } = await db.from(T).select('id, name, is_template, thumb, updated_by, updated_at').eq('gender', p.get('gender') === 'F' ? 'F' : 'M').order('updated_at', { ascending: false }).limit(200)
  if (error) return NextResponse.json({ designs: [], note: /social_designs|schema cache|does not exist/i.test(error.message) ? NEED : error.message })
  return NextResponse.json({ designs: data ?? [] })
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const b = await req.json().catch(() => null)
  if (!b) return fail('Nothing came through', 400)
  const name = String(b.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
  if (!name) return fail('Give the post a name', 400)
  const design = cleanDesign(b.design)
  const thumb = typeof b.thumb === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(b.thumb) && b.thumb.length < 120_000 ? b.thumb : null
  const db = createSupabaseAdmin(), id = uuid(b.id ?? null)
  const row = { gender: b.gender === 'F' ? 'F' : 'M', name, is_template: !!b.is_template, design, thumb, updated_by: user.email ?? null, updated_at: new Date().toISOString() }
  const q = id ? db.from(T).update(row).eq('id', id).select('id').maybeSingle() : db.from(T).insert({ ...row, created_by: user.email ?? null }).select('id').single()
  const { data, error } = await q
  if (error) return fail(error.message)
  if (!data) return fail('That post is gone — save it as a new one', 404)
  await logAdmin(db, { admin_email: user.email ?? null, action: id ? 'social_design_save' : 'social_design_new', entity_type: 'social_designs', entity_id: data.id, details: { name, gender: row.gender, is_template: row.is_template, layers: design.layers.length } })
  return NextResponse.json({ id: data.id })
}

export async function DELETE(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const id = uuid(req.nextUrl.searchParams.get('id'))
  if (!id) return fail('Bad post', 400)
  const db = createSupabaseAdmin()
  const { data, error } = await db.from(T).delete().eq('id', id).select('name').maybeSingle()
  if (error) return fail(error.message)
  await logAdmin(db, { admin_email: user.email ?? null, action: 'social_design_delete', entity_type: 'social_designs', entity_id: id, details: { name: data?.name ?? null } })
  return NextResponse.json({ ok: true })
}

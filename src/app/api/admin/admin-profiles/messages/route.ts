// User Profiles → Messages (Kyle 2026-12-11): the message center. Owner only.
//   GET                      → { messages: [...with seen counts], live }
//   POST { ...message }      → creates one
//   PATCH { id, active }     → turns one on or off
//   DELETE { id }            → deletes one (and who closed it)
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { logAdmin } from '@/lib/adminLog'
import { MESSAGES_LIVE, cleanLink, type Audience } from '@/lib/userMessages'
import { checkSuperAdmin } from '../_auth'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
const AUD: Audience[] = ['all', 'admin', 'school', 'user', 'picked']
const isDay = (d: unknown) => d == null || d === '' || (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))

export async function GET() {
  if (!(await checkSuperAdmin())) return bad('Unauthorized', 401)
  const db = createSupabaseAdmin()
  const { data, error } = await db.from('user_messages').select('*').order('created_at', { ascending: false })
  if (error) return NextResponse.json({ messages: [], live: MESSAGES_LIVE, needsMigration: true })
  const { data: reads } = await db.from('user_message_reads').select('message_id')
  const seen = new Map<number, number>()
  for (const r of reads ?? []) seen.set(r.message_id, (seen.get(r.message_id) ?? 0) + 1)
  return NextResponse.json({ messages: (data ?? []).map(m => ({ ...m, seen: seen.get(m.id) ?? 0 })), live: MESSAGES_LIVE })
}

export async function POST(req: NextRequest) {
  const me = await checkSuperAdmin()
  if (!me) return bad('Unauthorized', 401)
  const b = await req.json().catch(() => ({})) as Record<string, unknown>
  const title = String(b.title ?? '').trim().slice(0, 120)
  const body = String(b.body ?? '').trim().slice(0, 2000)
  if (!title || !body) return bad('A message needs a title and words')
  const audience = b.audience as Audience
  if (!AUD.includes(audience)) return bad('Pick who gets it')
  const user_ids = audience === 'picked' ? [...new Set((Array.isArray(b.user_ids) ? b.user_ids : []).map(String))] : []
  if (audience === 'picked' && !user_ids.length) return bad('Pick at least one person')
  const link_text = String(b.link_text ?? '').trim().slice(0, 80) || null
  const link_href = cleanLink(b.link_href)
  if (link_href === undefined) return bad("The link isn't a page (/h2h) or a web address")
  if (!!link_text !== !!link_href) return bad('A link needs both its words and where it goes')
  if (!isDay(b.starts_on) || !isDay(b.ends_on)) return bad('Dates look like 2026-12-15')
  const starts_on = (b.starts_on as string) || null, ends_on = (b.ends_on as string) || null
  if (starts_on && ends_on && ends_on < starts_on) return bad('The last day is before the first day')
  const db = createSupabaseAdmin()
  const { data, error } = await db.from('user_messages').insert({ title, body, link_text, link_href, audience, user_ids, starts_on, ends_on, active: true, created_by: me.email ?? null }).select('id').single()
  if (error) return bad(error.message, 500)
  await logAdmin(db, { admin_email: me.email ?? null, action: 'user_message_sent', entity_type: 'user_message', entity_id: String(data.id), details: { title, audience, picked: user_ids.length } })
  return NextResponse.json({ ok: true, id: data.id })
}

export async function PATCH(req: NextRequest) {
  const me = await checkSuperAdmin()
  if (!me) return bad('Unauthorized', 401)
  const { id, active } = await req.json().catch(() => ({})) as { id?: number; active?: boolean }
  if (!Number.isInteger(id) || typeof active !== 'boolean') return bad('id and active are required')
  const db = createSupabaseAdmin()
  const { error } = await db.from('user_messages').update({ active }).eq('id', id!)
  if (error) return bad(error.message, 500)
  await logAdmin(db, { admin_email: me.email ?? null, action: active ? 'user_message_on' : 'user_message_off', entity_type: 'user_message', entity_id: String(id) })
  return NextResponse.json({ ok: true })
}

export async function DELETE(req: NextRequest) {
  const me = await checkSuperAdmin()
  if (!me) return bad('Unauthorized', 401)
  const { id } = await req.json().catch(() => ({})) as { id?: number }
  if (!Number.isInteger(id)) return bad('id is required')
  const db = createSupabaseAdmin()
  const { data: before } = await db.from('user_messages').select('*').eq('id', id!).maybeSingle()
  const { error } = await db.from('user_messages').delete().eq('id', id!)
  if (error) return bad(error.message, 500)
  await logAdmin(db, { admin_email: me.email ?? null, action: 'user_message_deleted', entity_type: 'user_message', entity_id: String(id), details: { before } })
  return NextResponse.json({ ok: true })
}

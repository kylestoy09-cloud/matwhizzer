// Home Page Banner tool (admin, Kyle 2026-12-09; universal 2026-12-10, one site-wide list): GET → all banners; POST { ...banner }
// adds one; PUT { id, ...banner } saves one; PATCH { order: [ids] } sets the rotation order; DELETE ?id removes one.
import { NextRequest, NextResponse } from 'next/server'
import { revalidateTag } from 'next/cache'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { cleanHref, HEX, type Audience } from '@/lib/homeBanners'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
const isDate = (d: unknown) => d == null || d === '' || (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
const AUD: Audience[] = ['all', 'signed_out', 'signed_in']
const done = () => revalidateTag('home-banners', { expire: 0 })   // the home page's next load

/** the fields from a request, checked; a string is the problem */
function fields(b: Record<string, unknown>): Record<string, unknown> | string {
  const t = (k: string, max = 300) => { const v = String(b[k] ?? '').trim(); return v ? v.slice(0, max) : null }
  const out: Record<string, unknown> = { name: t('name', 120), lead: t('lead'), body: t('body', 500), link_text: t('link_text', 80) }
  if (!out.name) return 'Give it a name (for this list)'
  if (!out.lead && !out.body) return 'Write the bold line or the rest of the line'
  const href = cleanHref(b.link_href)
  if (href === undefined) return "The link isn't a page (/h2h) or a web address"
  if (!!out.link_text !== !!href) return 'A link needs both its words and where it goes'
  out.link_href = href
  for (const k of ['bg_color', 'border_color', 'text_color']) { const v = String(b[k] ?? ''); if (!HEX.test(v)) return `${k.replace('_', ' ')} must be a color like #d4192a`; out[k] = v.toLowerCase() }
  out.audience = AUD.includes(b.audience as Audience) ? b.audience : 'all'
  out.active = b.active !== false
  if (!isDate(b.starts_on) || !isDate(b.ends_on)) return 'Dates look like 2026-12-15'
  out.starts_on = b.starts_on || null; out.ends_on = b.ends_on || null
  if (out.starts_on && out.ends_on && (out.ends_on as string) < (out.starts_on as string)) return 'The last day is before the first day'
  return out
}

export async function GET() {
  if (!(await getAdminUser())) return bad('Forbidden', 403)
  const { data, error } = await createSupabaseAdmin().from('home_banners').select('*').order('sort_order').order('created_at')
  if (error) return bad(error.message, 500)
  return NextResponse.json({ rows: data ?? [] })
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return bad('Forbidden', 403)
  const b = await req.json().catch(() => ({}))
  const f = fields(b)
  if (typeof f === 'string') return bad(f)
  const db = createSupabaseAdmin()
  const { data: last } = await db.from('home_banners').select('sort_order').order('sort_order', { ascending: false }).limit(1)
  const { data, error } = await db.from('home_banners').insert({ ...f, sort_order: ((last?.[0]?.sort_order as number | undefined) ?? -1) + 1, updated_by: user.email ?? null }).select('*').single()
  if (error) return bad(error.message, 500)
  done()
  return NextResponse.json({ row: data })
}

export async function PUT(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return bad('Forbidden', 403)
  const b = await req.json().catch(() => ({}))
  if (typeof b.id !== 'string') return bad('id required')
  const f = fields(b)
  if (typeof f === 'string') return bad(f)
  const { data, error } = await createSupabaseAdmin().from('home_banners').update({ ...f, updated_at: new Date().toISOString(), updated_by: user.email ?? null }).eq('id', b.id).select('*').single()
  if (error) return bad(error.message, 500)
  done()
  return NextResponse.json({ row: data })
}

export async function PATCH(req: NextRequest) {
  if (!(await getAdminUser())) return bad('Forbidden', 403)
  const b = await req.json().catch(() => ({}))
  if (!Array.isArray(b.order)) return bad('order required')
  const db = createSupabaseAdmin()
  for (const [i, id] of (b.order as string[]).entries()) await db.from('home_banners').update({ sort_order: i }).eq('id', id)
  done()
  return NextResponse.json({ ok: true })
}

export async function DELETE(req: NextRequest) {
  if (!(await getAdminUser())) return bad('Forbidden', 403)
  const id = req.nextUrl.searchParams.get('id')
  if (!id) return bad('id required')
  const { error } = await createSupabaseAdmin().from('home_banners').delete().eq('id', id)
  if (error) return bad(error.message, 500)
  done()
  return NextResponse.json({ ok: true })
}

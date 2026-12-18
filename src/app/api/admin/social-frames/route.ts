// Photo frames (Kyle 2026-12-06), stored in the public social-frames bucket (docs/migrations/20261206_social_frames_bucket.sql).
//   GET                         → { frames: [{ key, label, url }] }
//   POST form { name, file }    → upload a frame (PNG with a see-through opening)
//   DELETE ?key=<file name>     → remove one
// Stickers (Kyle 2026-12-18, Social Media → Create) are kept in the same bucket under stickers/: add kind=sticker to
// any of the three calls.
// Admin only.
import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'

export const dynamic = 'force-dynamic'
const BUCKET = 'social-frames'
const NEED = 'Run docs/migrations/20261206_social_frames_bucket.sql first'
const label = (key: string) => key.replace(/-[0-9a-f]{8}\.png$/i, '').replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase())

const dirOf = (kind: unknown) => (kind === 'sticker' ? 'stickers/' : '')

export async function GET(req: NextRequest) {
  if (!(await getAdminUser())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const db = createSupabaseAdmin()
  const dir = dirOf(req.nextUrl.searchParams.get('kind'))
  const { data, error } = await db.storage.from(BUCKET).list(dir.replace(/\/$/, ''), { limit: 200, sortBy: { column: 'created_at', order: 'asc' } })
  if (error) return NextResponse.json({ frames: [], note: /bucket/i.test(error.message) ? NEED : error.message })
  const frames = (data ?? []).filter(f => f.name.endsWith('.png')).map(f => ({ key: f.name, label: label(f.name), url: db.storage.from(BUCKET).getPublicUrl(dir + f.name).data.publicUrl }))
  return NextResponse.json({ frames })
}

export async function POST(req: NextRequest) {
  if (!(await getAdminUser())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const form = await req.formData()
  const file = form.get('file') as File | null
  const name = String(form.get('name') ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'frame'
  if (!file) return NextResponse.json({ error: 'Pick a frame file' }, { status: 400 })
  if (file.type !== 'image/png') return NextResponse.json({ error: 'A PNG, please (it keeps the see-through parts)' }, { status: 400 })
  if (file.size > 10 * 1024 * 1024) return NextResponse.json({ error: 'Frames up to 10 MB' }, { status: 400 })
  const db = createSupabaseAdmin()
  const dir = dirOf(form.get('kind'))
  const key = `${name}-${randomUUID().slice(0, 8)}.png`
  const { error } = await db.storage.from(BUCKET).upload(dir + key, Buffer.from(await file.arrayBuffer()), { contentType: 'image/png', upsert: false })
  if (error) return NextResponse.json({ error: /bucket/i.test(error.message) ? NEED : error.message }, { status: 500 })
  return NextResponse.json({ frame: { key, label: label(key), url: db.storage.from(BUCKET).getPublicUrl(dir + key).data.publicUrl } })
}

export async function DELETE(req: NextRequest) {
  if (!(await getAdminUser())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const key = req.nextUrl.searchParams.get('key') ?? ''
  if (!/^[a-z0-9-]+\.png$/.test(key)) return NextResponse.json({ error: 'Bad frame' }, { status: 400 })
  const { error } = await createSupabaseAdmin().storage.from(BUCKET).remove([dirOf(req.nextUrl.searchParams.get('kind')) + key])
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}

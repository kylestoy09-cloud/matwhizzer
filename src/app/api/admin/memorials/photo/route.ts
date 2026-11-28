// A memorial photo (Kyle 2026-11-28): POST form { gender, root_id, file } → uploaded to the public memorial-photos bucket
// (docs/migrations/20261128_memorial_photos_bucket.sql) and saved on the tournament's memorial row. Admin only.
import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { memorialTable } from '@/lib/tournamentMemorials'

export const dynamic = 'force-dynamic'
const BUCKET = 'memorial-photos'
const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const form = await req.formData()
  const g = form.get('gender') === 'F' ? 'F' : form.get('gender') === 'M' ? 'M' : null
  const root = String(form.get('root_id') ?? '')
  const file = form.get('file') as File | null
  if (!g || !root || !file) return NextResponse.json({ error: 'gender, root_id and file needed' }, { status: 400 })
  if (!TYPES[file.type]) return NextResponse.json({ error: 'A JPG, PNG or WebP image, please' }, { status: 400 })
  if (file.size > 5 * 1024 * 1024) return NextResponse.json({ error: 'Images up to 5 MB' }, { status: 400 })
  const db = createSupabaseAdmin()
  const path = `${g === 'F' ? 'girls' : 'boys'}/${root}-${randomUUID().slice(0, 8)}.${TYPES[file.type]}`
  const { error } = await db.storage.from(BUCKET).upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false })
  if (error) return NextResponse.json({ error: /bucket/i.test(error.message) ? 'Run docs/migrations/20261128_memorial_photos_bucket.sql first' : error.message }, { status: 500 })
  const url = db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
  const { error: e } = await db.from(memorialTable(g)).upsert({ root_id: root, photo_url: url, guessed: false, updated_at: new Date().toISOString(), updated_by: user.email ?? null }, { onConflict: 'root_id' })
  if (e) return NextResponse.json({ error: e.message }, { status: 500 })
  return NextResponse.json({ url })
}

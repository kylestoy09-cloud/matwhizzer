// A picture for a 7 Things article (Kyle 2026-12-18): POST form { gender, file } → uploaded to the public article-photos
// bucket (docs/migrations/20261218_article_photos_bucket.sql) → { url }. The hub keeps the url on the edition and saves it
// with the edition; nothing is saved here. Admin only.
import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { PHOTO_BUCKET } from '@/lib/sevenThingsShared'
import { easternDate } from '@/lib/challenge'

export const dynamic = 'force-dynamic'
const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const form = await req.formData()
  const g = form.get('gender') === 'F' ? 'girls' : 'boys'
  const file = form.get('file') as File | null
  if (!file) return NextResponse.json({ error: 'No picture came through' }, { status: 400 })
  if (!TYPES[file.type]) return NextResponse.json({ error: 'A JPG, PNG or WebP picture, please' }, { status: 400 })
  if (file.size > 4 * 1024 * 1024) return NextResponse.json({ error: 'Pictures up to 4 MB' }, { status: 400 })
  const db = createSupabaseAdmin()
  const path = `${g}/${easternDate()}-${randomUUID().slice(0, 8)}.${TYPES[file.type]}`
  const { error } = await db.storage.from(PHOTO_BUCKET).upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false })
  if (error) return NextResponse.json({ error: /bucket/i.test(error.message) ? 'The picture folder is not set up yet: run docs/migrations/20261218_article_photos_bucket.sql' : error.message }, { status: 500 })
  return NextResponse.json({ url: db.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl })
}

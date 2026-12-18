// A photo in a saved social post: POST form { file } → the public social-designs bucket → { url }. Called only when a
// post with a photo from the device is saved (a post that's only downloaded never sends its photo anywhere). Admin only.
import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { DESIGN_BUCKET } from '@/lib/socialDesign'

export const dynamic = 'force-dynamic'
const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png' }

export async function POST(req: NextRequest) {
  if (!(await getAdminUser())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const file = (await req.formData()).get('file') as File | null
  if (!file || !TYPES[file.type]) return NextResponse.json({ error: 'A JPG or PNG picture, please' }, { status: 400 })
  if (file.size > 4 * 1024 * 1024) return NextResponse.json({ error: 'Pictures up to 4 MB' }, { status: 400 })
  const db = createSupabaseAdmin()
  const path = `photos/${new Date().toISOString().slice(0, 10)}-${randomUUID().slice(0, 8)}.${TYPES[file.type]}`
  const { error } = await db.storage.from(DESIGN_BUCKET).upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false })
  if (error) return NextResponse.json({ error: /bucket/i.test(error.message) ? 'Saving is not set up yet: run docs/migrations/20261218_social_designs.sql' : error.message }, { status: 500 })
  return NextResponse.json({ url: db.storage.from(DESIGN_BUCKET).getPublicUrl(path).data.publicUrl })
}

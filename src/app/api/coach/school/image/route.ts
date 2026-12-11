// Coach area → School: upload the school's logo or banner (Kyle 2026-12-11: "let them change their graphic, banner").
// POST form { school, program, kind: 'logo' | 'banner', file } → the public school-images bucket; returns the address.
// The School page then saves it (logo_url) — nothing on the school changes until then.
import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { requireCoach, type Program } from '@/lib/auth/coachAccess'

export const dynamic = 'force-dynamic'
const BUCKET = 'school-images'
const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

export async function POST(req: NextRequest) {
  const form = await req.formData()
  const school = Number(form.get('school'))
  const program = String(form.get('program')) as Program
  if (!(await requireCoach(school, program))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const kind = form.get('kind') === 'banner' ? 'banner' : 'logo'
  const file = form.get('file') as File | null
  if (!file || !TYPES[file.type]) return NextResponse.json({ error: 'A JPG, PNG or WebP image, please' }, { status: 400 })
  if (file.size > 5 * 1024 * 1024) return NextResponse.json({ error: 'Images up to 5 MB' }, { status: 400 })
  const db = createSupabaseAdmin()
  const path = `${school}/${kind}-${randomUUID().slice(0, 8)}.${TYPES[file.type]}`
  const { error } = await db.storage.from(BUCKET).upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false })
  if (error) return NextResponse.json({ error: /bucket/i.test(error.message) ? 'Run docs/migrations/20261211_coach_portal.sql first' : error.message }, { status: 500 })
  return NextResponse.json({ url: db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl })
}

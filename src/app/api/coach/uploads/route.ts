// Coach area → Import (Kyle 2026-12-11: "an import menu where they can upload old match history if they want to give us
// access to more past year's data"). Files go to the private school-uploads bucket; Mat Whizzer reviews and imports them
// by hand (Admin → School Requests). docs/migrations/20261211_history_uploads.sql
//   GET ?school&program                                   → { uploads }  this program's uploads and where they stand
//   POST { school, program, action: 'start', name, size } → { path, token }  a signed link the browser uploads straight to
//   POST { school, program, action: 'done', files: [{ path, name, size }], seasons, note } → saved; Kyle gets an email
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { requireCoach, type Program } from '@/lib/auth/coachAccess'
import { alertUpload } from '@/lib/schoolRequests'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
const MAX = 50 * 1024 * 1024
const BUCKET = 'school-uploads'
const missing = (m: string) => /school_uploads|bucket|not found/i.test(m) ? 'Uploads aren’t turned on yet. Try again soon.' : m

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams
  const school = Number(p.get('school')), program = p.get('program') as Program
  if (!(await requireCoach(school, program))) return bad('Unauthorized', 401)
  const { data, error } = await createSupabaseAdmin().from('school_uploads').select('id, file_name, size_bytes, seasons, note, status, admin_note, created_at').eq('school_id', school).eq('program', program).order('created_at', { ascending: false })
  if (error) return NextResponse.json({ uploads: [], needsMigration: true })
  return NextResponse.json({ uploads: data ?? [] })
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const school = Number(b.school), program = (b.program ?? null) as Program | null
  const c = await requireCoach(school, program)
  if (!c || !program) return bad('Unauthorized', 401)
  const db = createSupabaseAdmin()
  const prefix = `${school}/${program}/`
  if (b.action === 'start') {
    const size = Number(b.size)
    if (!Number.isFinite(size) || size <= 0) return bad('Pick a file')
    if (size > MAX) return bad('Each file can be up to 50 MB')
    const safe = String(b.name ?? 'file').replace(/[^\w.\- ]+/g, '').replace(/\s+/g, '_').slice(-120) || 'file'
    const path = `${prefix}${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safe}`
    const { data, error } = await db.storage.from(BUCKET).createSignedUploadUrl(path)
    if (error || !data) return bad(missing(error?.message ?? 'Could not start the upload'), 500)
    return NextResponse.json({ path: data.path, token: data.token })
  }
  if (b.action === 'done') {
    const files = (Array.isArray(b.files) ? b.files : []).filter((f: { path?: unknown }) => typeof f?.path === 'string' && f.path.startsWith(prefix)).slice(0, 50)
    if (!files.length) return bad('No files')
    const seasons = String(b.seasons ?? '').trim().slice(0, 200) || null, note = String(b.note ?? '').trim().slice(0, 2000) || null
    const rows = files.map((f: { path: string; name?: unknown; size?: unknown }) => ({ school_id: school, program, path: f.path, file_name: String(f.name ?? f.path.split('/').pop()).slice(0, 200), size_bytes: Number(f.size) || null, seasons, note, created_by_user: c.userId, created_by_email: c.email }))
    const { error } = await db.from('school_uploads').insert(rows)
    if (error) return bad(missing(error.message), 500)
    await logAdmin(db, { admin_email: c.email, action: 'coach_history_upload', entity_type: 'school', entity_id: String(school), details: { program, files: rows.map((r: { file_name: string }) => r.file_name), seasons } })
    if (!c.isAdmin) await alertUpload(db, { school_id: school, program, files: rows.map((r: { file_name: string }) => r.file_name), seasons, note, created_by_email: c.email })
    return NextResponse.json({ ok: true })
  }
  // a file over 50 MB (Kyle 2026-12-11: "have them click something for us to reach out and figure out a work around"):
  // a request on the School uploads list with no file (path ''), and the same alert as an upload
  if (b.action === 'big') {
    const name = String(b.name ?? '').trim().slice(0, 150), size = Number(b.size) || null
    const seasons = String(b.seasons ?? '').trim().slice(0, 200) || null, note = String(b.note ?? '').trim().slice(0, 2000) || null
    const file_name = `Large file: reach out to ${c.email ?? 'the coach'}${name ? ` (${name})` : ''}`
    const { error } = await db.from('school_uploads').insert({ school_id: school, program, path: '', file_name, size_bytes: size, seasons, note, created_by_user: c.userId, created_by_email: c.email })
    if (error) return bad(missing(error.message), 500)
    await logAdmin(db, { admin_email: c.email, action: 'coach_history_large_file', entity_type: 'school', entity_id: String(school), details: { program, name, size } })
    if (!c.isAdmin) await alertUpload(db, { school_id: school, program, files: [file_name], seasons, note, created_by_email: c.email })
    return NextResponse.json({ ok: true })
  }
  return bad('Unknown action')
}

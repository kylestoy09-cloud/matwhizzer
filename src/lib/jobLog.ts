// Every nightly job run leaves a line in the admin activity log (season-readiness review 2026-11-30: rating runs left
// no record, so a failing nightly job would go unnoticed). Action 'job_run': which job, cron or by hand, ok or the
// error, how long, and the job's own summary. A failed log never fails the job (src/lib/adminLog.ts).
import type { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { logAdmin } from '@/lib/adminLog'

const isCron = (req: NextRequest) => {
  const s = process.env.CRON_SECRET
  return !!s && (req.headers.get('authorization') === `Bearer ${s}` || req.headers.get('x-cron-secret') === s)
}

/** Runs a job handler and logs the outcome; an exception becomes a 500 with its message (and is logged) */
export async function loggedJob(job: string, req: NextRequest, run: () => Promise<NextResponse>): Promise<NextResponse> {
  const started = Date.now()
  const trigger = isCron(req) ? 'cron' : 'manual'
  const gender = req.nextUrl.searchParams.get('gender')
  let res: NextResponse
  try {
    res = await run()
  } catch (e) {
    const { NextResponse } = await import('next/server')
    res = NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
  const body = await res.clone().json().catch(() => ({})) as Record<string, unknown>
  if (res.status === 401 || body.dry_run || body.skipped) return res   // nothing ran (a dry run reports itself)
  const summary = Object.fromEntries(Object.entries(body).filter(([k]) => !['rows'].includes(k)))
  await logAdmin(createSupabaseAdmin(), {
    admin_email: trigger === 'cron' ? 'cron' : null, action: 'job_run', entity_type: job, entity_id: (body.gender as string | undefined) ?? gender,
    details: { job, trigger, ok: res.status < 400, status: res.status, duration_ms: Date.now() - started, ...summary },
  })
  return res
}

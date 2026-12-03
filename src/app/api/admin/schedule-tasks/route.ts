// Make today's schedule tasks now (the Season dashboard calls it on open; the hourly cron does the same). Admin only.
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { syncScheduleTasks } from '@/lib/scheduleTasks'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  if (!await getAdminUser()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const g = req.nextUrl.searchParams.get('gender') === 'F' ? 'F' : 'M'
  return NextResponse.json(await syncScheduleTasks(createSupabaseAdmin(), g))
}

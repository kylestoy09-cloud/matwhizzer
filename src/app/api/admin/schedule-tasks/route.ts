// Make today's schedule tasks now (the Season dashboard calls it on open; the hourly cron does the same). Admin only.
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { plannedTasksForDay, syncScheduleTasks } from '@/lib/scheduleTasks'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  if (!await getAdminUser()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const g = req.nextUrl.searchParams.get('gender') === 'F' ? 'F' : 'M'
  return NextResponse.json(await syncScheduleTasks(createSupabaseAdmin(), g))
}

// GET ?gender=&day=YYYY-MM-DD → the schedule tasks due that day, made or still to be made (the task panel's day view)
export async function GET(req: NextRequest) {
  if (!await getAdminUser()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const g = req.nextUrl.searchParams.get('gender') === 'F' ? 'F' : 'M'
  const day = req.nextUrl.searchParams.get('day') ?? ''
  if (!/^\d{4}-\d\d-\d\d$/.test(day)) return NextResponse.json({ error: 'day=YYYY-MM-DD' }, { status: 400 })
  return NextResponse.json(await plannedTasksForDay(createSupabaseAdmin(), g, day))
}

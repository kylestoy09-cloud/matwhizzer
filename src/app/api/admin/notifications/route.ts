// Admin notifications for one side (src/lib/adminNotifications.ts). Admin only.
//   GET ?gender=M|F[&count=1] → { count, items }
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { adminNotifications } from '@/lib/adminNotifications'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!await getAdminUser()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const g = req.nextUrl.searchParams.get('gender') === 'F' ? 'F' : 'M'
  const items = await adminNotifications(g, createSupabaseAdmin())
  return NextResponse.json({ count: items.length, items: req.nextUrl.searchParams.get('count') === '1' ? [] : items }, { headers: { 'Cache-Control': 'private, no-store' } })
}

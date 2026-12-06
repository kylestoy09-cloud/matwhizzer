// A wrestler's name for the H2H page opened on a pair (?a=&b=, Kyle 2026-12-06). GET ?id → { id, first_name, last_name }.
import { NextRequest, NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase/public-cached'
import { PUBLIC_CDN_HEADERS } from '@/lib/supabase/public-cached'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id') ?? ''
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Bad id' }, { status: 400 })
  const { data } = await supabase.from('wrestlers').select('id, first_name, last_name').eq('id', id).maybeSingle()
  return NextResponse.json(data ?? {}, { headers: PUBLIC_CDN_HEADERS })
}

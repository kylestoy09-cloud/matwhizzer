// The world stage for the live site (Kyle 2026-11-30): NJSIAA wrestlers on Team USA, cached 5 minutes like the other
// public reads (service role; the world tables aren't public). The Aesthetic mock reads fresh.
import { unstable_cache } from 'next/cache'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { worldNjRoster } from '@/lib/world/career'

const DEPLOY = process.env.VERCEL_DEPLOYMENT_ID ?? 'local'
export const loadWorldRoster = (fresh = false) => (fresh ? worldNjRoster(createSupabaseAdmin()) : unstable_cache(() => worldNjRoster(createSupabaseAdmin()), ['world-roster', DEPLOY], { revalidate: 300, tags: ['world-pages'] })())

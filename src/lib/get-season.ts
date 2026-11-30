import { headers } from 'next/headers'
import { getSeasons, getHistorySeasons } from '@/lib/seasons-server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { liveSeasonId, SEASON_HEADER, type Gender } from '@/lib/seasons'

// The season a page shows comes from its address (?season=2025), never a cookie (season-readiness review 2026-11-30:
// Kyle "put the season in the url"). A page that read the visitor's cookie couldn't be kept by Vercel's network, so
// every visit rebuilt it. src/proxy.ts copies ?season= into a request header the helpers below read (so no page needs
// its own plumbing), and adds ?season= to the address for a visitor who picked an older season this session (the
// picker's session cookie), so a pick still follows them from page to page. No ?season= = the live season.
async function seasonInAddress(): Promise<number> {
  return parseInt((await headers()).get(SEASON_HEADER) ?? '')
}

/** The season in the address if it's public for the program, otherwise the program's live season. */
export async function getActiveSeason(gender: Gender): Promise<number> {
  const [picked, seasons] = await Promise.all([seasonInAddress(), getSeasons()])
  if (seasons.some(s => s.id === picked && s.public_genders.includes(gender))) return picked
  const live = liveSeasonId(seasons, gender)
  if (live === undefined) throw new Error('No seasons found')
  return live
}

/** The Schools directory's season (Kyle 2026-11-14): the visitor's pick, else the live season once its competition has
 *  begun ("Competition May Begin" on its season_calendar), and until then the season before — a new season's directory
 *  is empty until it starts. */
export async function getDirectorySeason(gender: Gender): Promise<number> {
  const [picked, seasons] = await Promise.all([seasonInAddress(), getSeasons()])
  if (seasons.some(s => s.id === picked && s.public_genders.includes(gender))) return picked
  const live = liveSeasonId(seasons, gender)
  if (live === undefined) throw new Error('No seasons found')
  const { data } = await createSupabaseAdmin().from('season_calendar').select('event_date, gender').eq('season_id', live).eq('label', 'Competition May Begin')
  const start = (data ?? []).filter(r => r.gender == null || r.gender === gender).map(r => r.event_date as string).sort()[0]
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
  if (!start || today >= start) return live
  return seasons.filter(s => s.id < live && s.public_genders.includes(gender)).sort((a, b) => b.id - a.id)[0]?.id ?? live
}

/** A season the district / region / state pages can show: the public seasons, the Playoff History seasons Kyle has
 *  switched on, and — for an admin only — the hidden ones, to check before switching them on (2026-11-14). */
export type PostseasonOption = { id: number; label: string; hidden: boolean }

// `fromUrl`: the Individual Post Season page (Kyle 2026-11-14) always opens on the live season; a year picked there rides
// in its own ?season= and the session pick doesn't follow it there, so coming back to the page starts over
export async function getPostseasonSeason(gender: Gender, fromUrl?: { season: string | undefined }): Promise<{ season: number; options: PostseasonOption[] }> {
  // Hidden Playoff History seasons: only on a preview deployment made to review them (REVIEW_HIDDEN_SEASONS=1, never
  // production). These pages are shared through Vercel's network, so they can't show an admin anything a fan can't
  // see (2026-11-30); hidden seasons are reviewed in the admin Tournament Hub's History.
  const [inAddress, seasons, history] = await Promise.all([seasonInAddress(), getSeasons(), getHistorySeasons(gender)])
  const options: PostseasonOption[] = [
    ...seasons.filter(s => s.public_genders.includes(gender)).map(s => ({ id: s.id, label: s.label, hidden: false })),
    ...history.filter(h => h.public || (process.env.VERCEL_ENV === 'preview' && process.env.REVIEW_HIDDEN_SEASONS === '1')).map(h => ({ id: h.id, label: h.label, hidden: !h.public })),
  ].sort((a, b) => b.id - a.id)
  const picked = fromUrl ? parseInt(fromUrl.season ?? '') : inAddress
  if (options.some(o => o.id === picked)) return { season: picked, options }
  const live = liveSeasonId(seasons, gender)
  if (live === undefined) throw new Error('No seasons found')
  return { season: live, options }
}

/** Whether this viewer sees Playoff History seasons that aren't switched on yet: an admin, or a preview deployment made
 *  to review them (REVIEW_HIDDEN_SEASONS=1, never production). Wrestler profiles and the year's wrestler search use it. */
export async function canSeeHiddenHistory(): Promise<boolean> {
  if (process.env.VERCEL_ENV === 'preview' && process.env.REVIEW_HIDDEN_SEASONS === '1') return true
  return !!(await getAdminUser().catch(() => null))
}

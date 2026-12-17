// The public 7 Things (Kyle 2026-12-08: "i published the 7 things from yesterday article and its supposed to go live"):
// the editions that are out — published and past their noon — newest first, in the shape the site draws them
// (src/lib/sevenThingsShared.ts publicShape). The home page shows the newest one in the Preseason Rankings card's place;
// Insight → 7 Things shows any of them by its No. (the Preseason Rankings edition is No. 1). Each side reads only its own
// table. Cached 2 minutes; the hub clears it when it publishes, unpublishes or saves an edition that is out.
import { unstable_cache } from 'next/cache'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { buildReport, publicShape, table, weekReport, type Edition, type Pick, type PublicEdition, type Report, type Side, type Tab } from '@/lib/sevenThingsShared'

export const SEVEN_THINGS_TAG = 'seven-things-public'

export const liveEditions = (g: Side) => unstable_cache(async (): Promise<PublicEdition[]> => {
  const now = new Date()
  const { data, error } = await createSupabaseAdmin().from(table(g)).select('*').eq('status', 'scheduled')
    .lte('publish_at', now.toISOString()).order('publish_at', { ascending: false }).limit(400)
  if (error) throw new Error(`${table(g)}: ${error.message}`)
  return ((data ?? []) as Edition[]).map(e => publicShape(e, g, now))
}, ['seven-things-live', g], { revalidate: 120, tags: [SEVEN_THINGS_TAG] })()

/** the newest edition that is out, or null (the home card then stays the Preseason Rankings edition) */
export async function newestEdition(g: Side): Promise<PublicEdition | null> {
  try { return await withTournaments(g, (await liveEditions(g))[0] ?? null) } catch { return null }
}

// ── the Weekly Report (Kyle 2026-12-08): Upcoming Week (published from the hub, lines drop off once their day has passed)
// and This Week's Report (the "Weekly" lines of the week's live Daily Reports). Weeks run Monday–Sunday.
export const weeklyTable = (g: Side) => (g === 'F' ? 'girls_weekly_reports' : 'boys_weekly_reports')
const plusDays = (d: string, n: number) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
export const mondayOf = (d: string) => { const t = new Date(`${d}T12:00:00Z`); return plusDays(d, -((t.getUTCDay() + 6) % 7)) }
export const todayEastern = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })

/** This Week's Report: the week's live editions' "Weekly" lines */
export const weekResults = (g: Side, week: string) => unstable_cache(async (): Promise<Report> => {
  const { data, error } = await createSupabaseAdmin().from(table(g)).select('covers_date, tabs').eq('status', 'scheduled')
    .lte('publish_at', new Date().toISOString()).gte('covers_date', week).lte('covers_date', plusDays(week, 6))
  if (error) throw new Error(`${table(g)}: ${error.message}`)
  return weekReport((data ?? []) as { covers_date: string | null; tabs: Tab[] }[])
}, ['seven-things-week-results', g, week], { revalidate: 120, tags: [SEVEN_THINGS_TAG] })()

/** Upcoming Week: the published report's lines whose day hasn't passed (today's still show) */
export const upcomingWeek = (g: Side, week: string) => unstable_cache(async (): Promise<{ report: Report; published_at: string } | null> => {
  const { data, error } = await createSupabaseAdmin().from(weeklyTable(g)).select('picks, published_at').eq('week_start', week).eq('status', 'published').maybeSingle()
  if (error || !data) return null
  const today = todayEastern()
  const picks = ((data.picks ?? []) as Pick[]).filter(p => !p.date || p.date >= today)
  return { report: buildReport(picks), published_at: data.published_at as string }
}, ['seven-things-upcoming', g, week, todayEastern()], { revalidate: 120, tags: [SEVEN_THINGS_TAG] })()

/** the newest published Upcoming Week whose week hasn't ended (Sunday's report for the coming week shows from Sunday) */
export const currentUpcomingWeek = (g: Side) => unstable_cache(async (): Promise<string | null> => {
  // this week's, or — from Sunday, once it is out — the coming week's (week_start ≤ tomorrow, the newest)
  const today = todayEastern()
  const { data } = await createSupabaseAdmin().from(weeklyTable(g)).select('week_start').eq('status', 'published').gte('week_start', mondayOf(today)).lte('week_start', plusDays(today, 1)).order('week_start', { ascending: false }).limit(1).maybeSingle()
  return (data?.week_start as string | undefined) ?? null
}, ['seven-things-upcoming-current', g, todayEastern()], { revalidate: 120, tags: [SEVEN_THINGS_TAG] })()

// ── the Tournament Report (Kyle 2026-12-16): a tab inside the edition, for its match day ──────────────────────────────
import { buildTournamentReport, readSettings } from '@/lib/tournamentReport'
import { shownTournaments, type DayTournaments } from '@/lib/tournamentReportShared'
import { getWorkingSeason } from '@/lib/season-context'

/** a match day's Tournament Report as readers get it: null unless he has it in the edition and there is a result to show */
export const dayTournaments = (g: Side, day: string) => unstable_cache(async (): Promise<DayTournaments | null> => {
  const db = createSupabaseAdmin()
  const settings = await readSettings(db, g, day)
  if (settings.on !== true) return null
  const season = await getWorkingSeason(g)
  const data = await buildTournamentReport(db, g, season.label, day)
  return shownTournaments(data, settings).length ? { data, settings } : null
}, ['tournament-day', g, day], { revalidate: 120, tags: [SEVEN_THINGS_TAG] })()

/** the edition, marked when its day's Tournament Report goes with it (the tab then loads it: /api/seven-things/tournaments) */
export async function withTournaments(g: Side, e: PublicEdition | null): Promise<PublicEdition | null> {
  if (!e?.covers) return e
  const has = await dayTournaments(g, e.covers).then(x => !!x).catch(() => false)
  return has ? { ...e, tournaments: true } : e
}

// Sponsor banners (Kyle 2026-12-15): one ad-size banner at the top of every public page. Mat Whizzer's sponsors and the
// sponsors of the schools the page is about take turns on it.
//   · a slot lasts `seconds`; a cycle is `slots` long, of which `school_slots` go to the school pool (default 15 s,
//     6 slots, 4 to schools: Kyle "schools will get 4 of every 6"). Set site-wide and per page on Sponsor Banners →
//     Page Splits.
//   · the school pool = the schools the page links to (a school page: that school; a match card: its two teams; the
//     standings: the schools in them; a 7 Things piece: the schools tagged). Home, the tournaments list, World Stage and
//     About have no pool: Whizzer sponsors only.
//   · a school with no sponsor for the page, or that waived it, gives its turn to the Whizzer sponsors; with no sponsor
//     at all the banner isn't there.
// No server code here: the admin page, the school's page and the banner all read it.

/** LIVE 2026-12-15 (Kyle: "looks great, let's ship"). ?sponsor_preview=1 no longer matters. */
export const SPONSORS_LIVE = true

export type SponsorPage = { key: string; label: string; pool: boolean }
export const SPONSOR_PAGES: SponsorPage[] = [
  { key: 'home', label: 'Home page', pool: false },
  { key: 'scores', label: 'Scores / schedule', pool: true },
  { key: 'matchcard', label: 'Match card / dual result', pool: true },
  { key: 'standings', label: 'Standings (conferences, sections, groups)', pool: true },
  { key: 'leaders', label: 'Leaders', pool: true },
  { key: 'tournaments', label: 'Tournaments list', pool: false },
  { key: 'tournament', label: 'Tournament pages', pool: true },
  { key: 'post_individual', label: 'Post season: individual', pool: true },
  { key: 'post_team', label: 'Post season: team', pool: true },
  { key: 'h2h_wrestler', label: 'H2H: wrestlers', pool: true },
  { key: 'h2h_team', label: 'H2H: teams', pool: true },
  { key: 'daily_report', label: '7 Things / Daily Report', pool: true },
  { key: 'rankings', label: 'Rankings', pool: true },
  { key: 'world', label: 'World Stage', pool: false },
  { key: 'about', label: 'About', pool: false },
  { key: 'school', label: 'School pages', pool: true },
  { key: 'wrestler', label: 'Wrestler profiles', pool: true },
  { key: 'other', label: 'Every other page', pool: true },
]
export const pageLabel = (k: string) => SPONSOR_PAGES.find(p => p.key === k)?.label ?? k
export const isSponsorPage = (k: unknown): k is string => SPONSOR_PAGES.some(p => p.key === k)

export type Split = { seconds: number; slots: number; school_slots: number }
export const DEFAULT_SPLIT: Split = { seconds: 15, slots: 6, school_slots: 4 }
export const cleanSplit = (s: Partial<Split>): Split => {
  const slots = Math.max(1, Math.min(24, Math.round(Number(s.slots) || DEFAULT_SPLIT.slots)))
  return { seconds: Math.max(3, Math.min(120, Math.round(Number(s.seconds) || DEFAULT_SPLIT.seconds))), slots, school_slots: Math.max(0, Math.min(slots, Math.round(Number(s.school_slots ?? DEFAULT_SPLIT.school_slots)))) }
}
/** a cycle's order: true = a school turn. The school turns are spread out (4 of 6 → S S W S S W). */
export function cyclePattern({ slots, school_slots }: Split): boolean[] {
  const out: boolean[] = []
  let owed = 0
  for (let i = 0; i < slots; i++) { owed += school_slots / slots; if (owed >= 1 - 1e-9 && out.filter(Boolean).length < school_slots) { out.push(true); owed -= 1 } else out.push(false) }
  // lead with the school turns: W S S W S S reads worse than S S W S S W
  return out.reverse()
}

/** which page a public address is (null: no banner there), and its side when the address says so */
export function pageFor(pathname: string, search = ''): { page: string; gender: 'M' | 'F' | null; layout: string } | null {
  const m = /^\/(boys|girls)(\/.*)?$/.exec(pathname)
  const q = new URLSearchParams(search).get('gender')
  const gender = m ? (m[1] === 'girls' ? 'F' : 'M') : q === 'girls' || q === 'F' ? 'F' : q === 'boys' || q === 'M' ? 'M' : /\/girls(\/|$)/.test(pathname) ? 'F' : /\/boys(\/|$)/.test(pathname) ? 'M' : null
  const p = (m ? m[2] ?? '' : pathname).replace(/\/+$/, '') || '/'
  const is = (re: RegExp) => re.test(p)
  if (is(/^\/(signin|signup|auth|forgot-password|email-confirmed|settings|profile|feedback|challenge|7-things-list|search)(\/|$)/)) return null
  const page =
    p === '/' ? (m ? 'home' : null)
    : is(/^\/schedule/) ? 'scores'
    : is(/^\/meets\//) ? 'matchcard'
    : is(/^\/(standings|conferences|sections|groups)/) ? 'standings'
    : is(/^\/leaderboards/) ? 'leaders'
    : is(/^\/tournaments\/.+|^\/jamborees\//) ? 'tournament'
    : is(/^\/tournaments$/) ? 'tournaments'
    : is(/^\/postseason\/team/) ? 'post_team'
    : is(/^\/(postseason|districts|regions|state)/) ? 'post_individual'
    : is(/^\/h2h/) ? (/team/i.test(search) ? 'h2h_team' : 'h2h_wrestler')
    : is(/^\/insight\/daily-report|^\/articles/) ? 'daily_report'
    : is(/^\/insight\/world-stage/) ? 'world'
    : is(/^\/(insight\/rankings|rankings)/) ? 'rankings'
    : is(/^\/(insight\/about|about)/) ? 'about'
    : is(/^\/schools\/.+/) ? 'school'
    : is(/^\/wrestler\//) ? 'wrestler'
    : 'other'
  if (!page) return null
  // the Page Layout key (finer than the page key: each post season page is placed on its own)
  const layout =
    is(/^\/districts/) ? 'districts' : is(/^\/regions/) ? 'regions' : is(/^\/state/) ? 'state'
    : is(/^\/postseason\/team/) ? 'post_team' : is(/^\/postseason/) ? 'postseason'
    : is(/^\/h2h/) ? 'h2h' : is(/^\/insight\/polls/) ? 'polls' : is(/^\/jamborees\//) ? 'jamboree'
    : is(/^\/tournaments\/.+/) ? 'tournament' : is(/^\/schools$/) ? 'schools_list' : is(/^\/college/) ? 'college'
    : is(/^\/insight\/(collegiate|off-season)/) ? 'insight_other' : is(/^\/insight$/) ? 'insight_other'
    : page
  return { page, gender, layout }
}

// ── Two banners (Kyle 2026-12-17: "one shared window. wrong move. each page will have a whizzer sponsor and a school
// sponsor - whizzer on top and school on bottom"). Each page type has two windows, placed on Sponsor Banners → Page
// Layout: the Mat Whizzer window (Whizzer sponsors only) and the school window (the sponsors of the schools the page is
// about). No more turns shared between them: each window changes its own banner every `seconds`. A window with nothing
// to show isn't there. Saved in sponsor_settings, key 'layout'. Off the site until `live` is switched on there.
/** where a window sits: counted in blocks of the page from its top or from its bottom (0 = the very top / very bottom) */
export type Placement = { from: 'top' | 'bottom'; n: number; off?: boolean }
export type PageLayout = { whizzer: Placement; school: Placement }
export const DEFAULT_LAYOUT: PageLayout = { whizzer: { from: 'top', n: 0 }, school: { from: 'bottom', n: 0 } }
export type LayoutSettings = { live: boolean; seconds: number; pages: Record<string, PageLayout> }
export const cleanPlacement = (v: unknown, d: Placement): Placement => {
  const x = (v ?? {}) as Partial<Placement>
  return { from: x.from === 'bottom' ? 'bottom' : x.from === 'top' ? 'top' : d.from, n: Math.max(0, Math.min(40, Math.round(Number(x.n) || 0))), ...(x.off ? { off: true } : {}) }
}
export const cleanPageLayout = (v: unknown): PageLayout => { const x = (v ?? {}) as Partial<PageLayout>; return { whizzer: cleanPlacement(x.whizzer, DEFAULT_LAYOUT.whizzer), school: cleanPlacement(x.school, DEFAULT_LAYOUT.school) } }
/** every page type that is placed, with the page key its sponsors come from and an example address (:school, :wrestler,
 *  :meet, :tournament, :district, :region, :conference are filled in by the tool) */
export type LayoutPage = { key: string; label: string; feed: string; example: string; pool: boolean }
export const LAYOUT_PAGES: LayoutPage[] = [
  { key: 'home', label: 'Home page', feed: 'home', example: '/:side', pool: false },
  { key: 'scores', label: 'Scores / schedule', feed: 'scores', example: '/:side/schedule', pool: true },
  { key: 'matchcard', label: 'Match card / dual result', feed: 'matchcard', example: '/meets/:meet', pool: true },
  { key: 'leaders', label: 'Leaderboards', feed: 'leaders', example: '/:side/leaderboards', pool: true },
  { key: 'tournaments', label: 'Tournament list', feed: 'tournaments', example: '/:side/tournaments', pool: false },
  { key: 'tournament', label: 'Tournament page', feed: 'tournament', example: '/tournaments/:tournament', pool: true },
  { key: 'jamboree', label: 'Jamboree page', feed: 'tournament', example: '/jamborees/:jamboree', pool: true },
  { key: 'post_team', label: 'Team post season', feed: 'post_team', example: '/postseason/team:teamside', pool: true },
  { key: 'districts', label: 'Districts', feed: 'post_individual', example: '/:side/districts/:district', pool: true },
  { key: 'regions', label: 'Regions', feed: 'post_individual', example: '/:side/regions/:region', pool: true },
  { key: 'state', label: 'States', feed: 'post_individual', example: '/:side/state', pool: true },
  { key: 'postseason', label: 'Post season page', feed: 'post_individual', example: '/:side/postseason', pool: true },
  { key: 'h2h', label: 'H2H', feed: 'h2h_wrestler', example: '/:side/h2h', pool: true },
  { key: 'polls', label: 'Polls', feed: 'other', example: '/:side/insight/polls', pool: true },
  { key: 'world', label: 'World Stage', feed: 'world', example: '/boys/insight/world-stage', pool: false },
  { key: 'daily_report', label: '7 Things / Daily Report', feed: 'daily_report', example: '/:side/insight/daily-report', pool: true },
  { key: 'rankings', label: 'Rankings', feed: 'rankings', example: '/:side/insight/rankings', pool: true },
  { key: 'standings', label: 'Standings (conferences, sections, groups)', feed: 'standings', example: '/conferences/:conference?gender=:side', pool: true },
  { key: 'school', label: 'School pages', feed: 'school', example: '/:side/schools/:school', pool: true },
  { key: 'schools_list', label: 'School list', feed: 'other', example: '/:side/schools', pool: true },
  { key: 'wrestler', label: 'Wrestler profiles', feed: 'wrestler', example: '/:side/wrestler/:wrestler', pool: true },
  { key: 'college', label: 'College pages', feed: 'other', example: '/:side/college', pool: true },
  { key: 'insight_other', label: 'Insight: Collegiate / Off-Season', feed: 'other', example: '/:side/insight/collegiate', pool: true },
  { key: 'other', label: 'Every other page', feed: 'other', example: '/ghost-champions', pool: true },
]
/** no banners at all in the two-banner layout (Kyle 2026-12-17: "not about we don't need to monetize that page") */
export const LAYOUT_NONE = new Set(['about'])
export const isLayoutPage = (k: unknown): k is string => LAYOUT_PAGES.some(p => p.key === k)
export const layoutLabel = (k: string) => LAYOUT_PAGES.find(p => p.key === k)?.label ?? k

// what the banner gets
export type Ad = { id: string; name: string; img: string; img_phone: string | null; link: string | null }
/** the school a sponsor's turn belongs to, for the thank-you bar under its banner (Kyle 2026-12-15, live the same day):
 *  the school's header colors and logo, "Boys Wrestling" / "Girls Wrestling", and the way its logo looks as drawn
 *  (schools.logo_direction, set in Admin → Schools → Mascot Directory; null = not set, so neither end is flipped) */
export type SchoolThanks = { name: string; program: string; bg: string; text: string; logo: string | null; faces?: 'left' | 'right' | null }
/** the thank-you bar's wording and font, set on Sponsor Banners → Thank-You Bar. {company} {school} {program} are filled in. */
export type ThanksLook = { on: boolean; message: string; font: string; schoolFont?: string }
export const DEFAULT_THANKS: ThanksLook = { on: true, message: 'Thanks {company} for supporting {school} {program}', font: 'Site default', schoolFont: 'Site default' }
/** the message in pieces, so the school's name can wear its own font (Kyle 2026-12-15: "let me have two fonts - i want
 *  the school to be a different font"): school = true marks the school's name */
export function thanksParts(message: string, company: string, s: Pick<SchoolThanks, 'name' | 'program'>): { text: string; school: boolean }[] {
  const fill = (t: string) => t.replace(/\{company\}/gi, company).replace(/\{program\}/gi, s.program).replace(/\s+/g, ' ')
  return (message || DEFAULT_THANKS.message).split(/(\{school\})/i).map(t => (/^\{school\}$/i.test(t) ? { text: s.name, school: true } : { text: fill(t), school: false })).filter(x => x.text)
}
export const thanksText = (message: string, company: string, s: Pick<SchoolThanks, 'name' | 'program'>) =>
  (message || DEFAULT_THANKS.message).replace(/\{company\}/gi, company).replace(/\{school\}/gi, s.name).replace(/\{program\}/gi, s.program).replace(/\s+/g, ' ').trim()
export type AdFeed = Split & { whizzer: Ad[]; schools: { school_id: number; ads: Ad[]; thanks?: SchoolThanks }[]; thanksLook?: ThanksLook; look?: SchoolThanks | null; layout?: { live: boolean; seconds: number; whizzer: Placement; school: Placement } | null }
/** the standard sizes: a leaderboard on a computer, a mobile banner on a phone */
export const AD_SIZE = { w: 728, h: 90 }, AD_PHONE = { w: 320, h: 50 }

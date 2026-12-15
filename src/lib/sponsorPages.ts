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
export function pageFor(pathname: string, search = ''): { page: string; gender: 'M' | 'F' | null } | null {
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
  return page ? { page, gender } : null
}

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
export type AdFeed = Split & { whizzer: Ad[]; schools: { school_id: number; ads: Ad[]; thanks?: SchoolThanks }[]; thanksLook?: ThanksLook; look?: SchoolThanks | null }
/** the standard sizes: a leaderboard on a computer, a mobile banner on a phone */
export const AD_SIZE = { w: 728, h: 90 }, AD_PHONE = { w: 320, h: 50 }

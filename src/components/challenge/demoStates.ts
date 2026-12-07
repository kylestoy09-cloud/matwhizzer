// Sample states for the Aesthetic Tool (Kyle 2026-12-07: "a way to test everything in the aesthetic tool from how it
// looks not logged in, to what it looks like logged in and also how the winners messages come through"). Made-up
// numbers; nothing here touches the real game.
export type DemoView = 'live' | 'out' | 'ready' | 'playing' | 'done' | 'winner' | 'winner-random'
export const DEMO_VIEWS: [DemoView, string][] = [['live', 'Live (as you)'], ['out', 'Signed out'], ['ready', 'Signed in'], ['playing', 'Playing'], ['done', 'Answered'], ['winner', 'Challenge winner'], ['winner-random', 'Random winner']]

const record = { week: { right: 4, wrong: 1 }, all: { right: 23, wrong: 7 } }
const ranks = { day: { rank: 12, of: 87 }, week: { rank: 8, of: 140 }, all: { rank: 31, of: 412 } }
const q = {
  available: true, topic: 'general', kind: 'rank' as const, time_limit_sec: 30, picks: 4,
  question: 'Rank these schools by most sectional titles, most first.',
  options: ['Phillipsburg', 'Delbarton', 'Hunterdon Central', 'Paramus Catholic'],
}
/** the challenge card's state for a view (null = the real one) */
export function demoChallenge(v: DemoView) {
  if (v === 'live') return null
  if (v === 'out') return { signedIn: false }
  if (v === 'ready') return { signedIn: true, ...q, status: 'ready' as const, record, ranks: { day: null, week: ranks.week, all: ranks.all } }
  if (v === 'playing') return { signedIn: true, ...q, status: 'playing' as const, ms_left: 30_000, record }
  return { signedIn: true, ...q, status: 'done' as const, is_correct: true, elapsed_ms: 7420, answer: [0, 1, 2, 3], correct: [0, 1, 2, 3], details: ['38 sectional titles', '29', '21', '17'], record: { week: { right: 5, wrong: 1 }, all: { right: 24, wrong: 7 } }, ranks }
}
/** the poll card's state for a view */
export function demoPoll(v: DemoView) {
  if (v === 'live') return null
  const base = { available: true, id: 0, question: 'Who wins the Region 2 title at 150?', answers: ['The top seed', 'The 2 seed', 'A dark horse'] }
  if (v === 'out') return { signedIn: false, voted: null, ...base }
  if (v === 'ready' || v === 'playing') return { signedIn: true, voted: null, ...base }
  return { signedIn: true, ...base, voted: 0, total: 214, pct: [52.3, 31.8, 15.9] }
}

// sample follows for My Schools / My Wrestlers (real schools' logos and colors; made-up events and bouts)
// sample dates from today (no fixed dates)
const inDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) }
const LOGO = (id: number) => `https://vhffduvgcljvhtlyqgcd.supabase.co/storage/v1/object/public/school-logos/colored/512/${id}.png`
export function demoFollowing(v: DemoView) {
  if (v === 'live' || v === 'out') return null
  const sch = [
    { id: 7, name: 'Phillipsburg', logo: LOGO(7), bg: null, color: '#52000E', color2: '#454444', primary: true, rank: 3, rankText: '3rd in State', next: { date: inDays(5), label: 'vs Hunterdon Central', href: null }, last: null },
    { id: 21, name: 'Bergen Catholic', logo: LOGO(21), bg: null, color: '#CC0022', color2: '#C8880A', primary: false, rank: 1, rankText: '1st in State', next: { date: inDays(4), label: '@ Don Bosco Prep', href: null }, last: null },
    { id: 252, name: 'Southern Regional', logo: LOGO(252), bg: null, color: '#000000', color2: '#C8880A', primary: false, rank: 7, rankText: '7th in State', next: { date: inDays(9), label: 'vs Toms River North', href: null }, last: null },
  ]
  const wr = [
    { id: 'demo-1', name: 'Sample Wrestler', school: 'Phillipsburg', weight: '144', rank: '#2 State', logo: LOGO(7), bg: null, color: '#52000E', color2: '#454444', last: { date: inDays(-2), won: true, how: 'Fall', opponent: 'A. Opponent' } },
    { id: 'demo-2', name: 'Another Wrestler', school: 'Bergen Catholic', weight: '157', rank: '#5 State', logo: LOGO(21), bg: null, color: '#CC0022', color2: '#C8880A', last: { date: inDays(-2), won: false, how: 'Dec 3-2', opponent: 'B. Opponent' } },
  ]
  return { schools: sch, wrestlers: wr } as never
}

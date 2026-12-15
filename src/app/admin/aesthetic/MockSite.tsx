'use client'
// Mock site for the Aesthetic Tool: the public top nav and each page it links to. Every page keeps the
// layout it has on the live site; only the frame is standardized: the header (title left with a rule,
// season picker, summary, tabs), tabs, buttons and tables (Kyle, 2026-11-06). Sample content only.
// The schedule keeps its own page (calendars work differently).

import { MockParentScoring } from './MockParentScoring'
import { MockAccess, ParentFlowOverlay } from './MockAccess'
import { ScoreCourse } from '@/app/whizzer-scoring-101/ScoreCourse'
import { JOIN_CLASS, JoinLabel, LiveScoringJoinStyle, LiveScoringJoinNote } from '@/components/site/LiveScoringJoin'
import { HomeBanner } from '@/components/site/HomeBannerBar'
import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { SitePageHeader } from '@/components/site/SitePageHeader'
import { SiteTabs } from '@/components/site/SiteTabs'
import { NumberTileGrid, type NumberTile } from '@/components/site/NumberTileGrid'
import { boysRegionOfDistrict, girlsRegionOfDistrict, type TileColors } from '@/lib/siteTheme'

import { SUMMARY_DEFAULTS, type SummaryKey } from '@/lib/siteLook'
import { AboutClient, type CalendarRow } from '@/app/(site)/about/AboutClient'
import { ScoreTicker } from '@/components/site/ScoreTicker'
import { ScheduleClient } from '@/app/(site)/schedule/ScheduleClient'
import { HomeTop } from '@/components/site/HomeTop'
import { TeamH2H } from '@/components/site/TeamH2H'
import type { PublicEdition } from '@/lib/sevenThingsShared'
import H2HPage from '@/app/(site)/h2h/page'
import type { DemoView } from '@/components/challenge/demoStates'
import { InsightRankings } from '@/components/site/rankings/InsightRankings'
import { PollCard } from '@/components/site/PollCard'
import { OffseasonBoard } from '@/components/site/OffseasonBoard'
import type { OffseasonBoardData } from '@/lib/offseasonPublic'
import { BOYS_DOCS_2027, GIRLS_DOCS_2027 } from '@/app/(site)/about/njsiaaDocs2027'
import { Bebas_Neue } from 'next/font/google'
import { SponsorBanner, demoFeed } from '@/components/site/SponsorBanner'

// the header tagline under the logo (Kyle 2026-12-04, mock first)
const bebas = Bebas_Neue({ weight: '400', subsets: ['latin'] })
export { SUMMARY_DEFAULTS, type SummaryKey }

export type MockLook = {
  fontFamily: string
  titleFontFamily?: string
  titleSize?: number
  summaries: Record<SummaryKey, string>
  size: number
  radius: number
  border: string
  showLogo: boolean
  headerLayout: 'live' | 'proposed'   // proposed: hamburger left of the logo, Boys / Girls left of the search
  boysTile: (region: number) => TileColors
  girlsTile: (region: number) => TileColors
}

type Page = 'access' | 'dual-result' | 'match-card' | 'conference' | 'group' | 'main' | 'tournament' | 'home' | 'schedule' | 'standings' | 'leaderboards' | 'tournaments' | 'ps-team' | 'ps-individual' | 'region' | 'district' | 'state' | 'h2h' | 'about' | 'school' | 'wrestler' | 'colleges' | 'college' | 'college-wrestler' | 'world-wrestler' | 'live-scoring'
// as in HeaderNav: Standings opens on click and has a Group / Conference menu; Post Season is menu only
const NAV: { key: Page | 'postseason'; label: string; menuOnly?: boolean; menu?: { key: Page; label: string; view?: string }[] }[] = [
  { key: 'schedule', label: 'Scores' },
  { key: 'standings', label: 'Standings', menu: [{ key: 'standings', label: 'Group', view: 'group' }, { key: 'standings', label: 'Conference', view: 'conference' }] },
  { key: 'leaderboards', label: 'Leaders' },
  { key: 'tournaments', label: 'Tournaments' },
  { key: 'postseason', label: 'Post Season', menuOnly: true, menu: [{ key: 'ps-team', label: 'Team' }, { key: 'ps-individual', label: 'Individual' }] },
  { key: 'h2h', label: 'H2H' },
  // Insight opens a menu of its tabs (Kyle 2026-11-18), as HeaderNav
  { key: 'about', label: 'Insight', menu: ['Daily Report', 'Rankings', 'Daily Challenge', 'Polls', 'Off-Season', 'Collegiate', 'World Stage', 'About'].map(t => ({ key: 'about' as Page, label: t, view: t })) },
]
// the live team bracket's group tabs (TeamBracketClient.tsx)
// Off-Season (Kyle 2026-11-13): after Polls, before About
// Collegiate (Kyle 2026-11-18): the college list, before About; World Stage (2026-11-30, mock): NJSIAA wrestlers on Team USA
const INSIGHT_TABS = ['Daily Report', 'Rankings', 'Daily Challenge', 'Polls', 'World Stage', 'About']   // Off-Season, Collegiate off 2026-12-10, as live
const TEAM_GROUPS = ['Group 1', 'Group 2', 'Group 3', 'Group 4', 'Group 5', 'Non-Public']
const BOYS_WEIGHTS = [106, 113, 120, 126, 132, 138, 144, 150, 157, 165, 175, 190, 215, 285]
const GIRLS_WEIGHTS = [100, 107, 114, 120, 126, 132, 138, 145, 152, 165, 185, 235]

// sample-content building blocks, in the site table standard (px-3 py-1)
function Table({ cols, rows }: { cols: string[]; rows: (string | number)[][] }) {
  return (
    <div className="overflow-x-auto border border-black">
      <table className="w-full text-[13px]">
        <thead><tr className="bg-slate-900 text-white">{cols.map(c => <th key={c} className="px-3 py-1 text-left text-xs font-bold uppercase tracking-wide whitespace-nowrap">{c}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className={i % 2 ? 'bg-slate-50' : 'bg-white'}>{r.map((c, j) => <td key={j} className="px-3 py-1 whitespace-nowrap">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}
const Section = ({ title, children, center = false }: { title: string; children: ReactNode; center?: boolean }) => (
  <section className="mt-8"><h2 className={`mb-3 text-lg font-bold text-slate-900 ${center ? 'text-center' : ''}`}>{title}</h2>{children}</section>
)
const SeasonPick = () => (
  <select className="bg-amber-50 border border-amber-300 font-semibold text-amber-800 text-sm py-0.5 pl-2 pr-2"><option>Current season</option><option>Previous season</option></select>
)

// On the Podium as a table: click a school to see its placers (weight, wrestler, place)
const PODIUM: { school: string; placers: [number, string, string][] }[] = [
  { school: 'St Joseph Regional', placers: [[113, 'Charles Esposito', '1st'], [120, 'Johnathon McGinty', '1st'], [285, 'Cristian Alvarez', '2nd'], [138, 'Adrian DeJesus', '3rd']] },
  { school: 'Bergen Catholic', placers: [[157, 'Gideon Gonzalez', '1st'], [165, 'Manny Gusfa', '4th'], [190, 'Ralphie Barca', '6th']] },
  { school: 'Delbarton', placers: [[106, 'Peter Terranova', '5th'], [120, 'Tommy Marchetti', '7th']] },
]
function PodiumTable() {
  const [open, setOpen] = useState<string | null>(null)
  return (
    <div className="overflow-x-auto border border-black">
      <table className="w-full text-[13px]">
        <thead><tr className="bg-slate-900 text-white">{['#', 'School', 'Placers'].map(c => <th key={c} className="px-3 py-1 text-left text-xs font-bold uppercase tracking-wide">{c}</th>)}</tr></thead>
        <tbody>
          {PODIUM.map((p, i) => (
            <Fragment key={p.school}>
              <tr className={i % 2 ? 'bg-slate-50' : 'bg-white'}>
                <td className="px-3 py-1">{i + 1}</td>
                <td className="px-3 py-1">
                  <button onClick={() => setOpen(o => (o === p.school ? null : p.school))} className="font-semibold text-slate-900 hover:underline">
                    {p.school} <span className="text-slate-400">{open === p.school ? '▴' : '▾'}</span>
                  </button>
                </td>
                <td className="px-3 py-1">{p.placers.length}</td>
              </tr>
              {open === p.school && (
                <tr><td colSpan={3} className="bg-slate-100 px-6 py-2">
                  <table className="text-[12px]"><thead><tr className="text-slate-500">{['Wt', 'Wrestler', 'Place'].map(c => <th key={c} className="px-3 py-0.5 text-left font-semibold">{c}</th>)}</tr></thead>
                    <tbody>{p.placers.map(([w, n, pl]) => <tr key={w}><td className="px-3 py-0.5">{w}</td><td className="px-3 py-0.5">{n}</td><td className="px-3 py-0.5">{pl}</td></tr>)}</tbody></table>
                </td></tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// the region / district switcher: the live pill buttons
function Pills({ items, active, onPick }: { items: { key: number; label: string }[]; active: number; onPick: (n: number) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map(it => (
        <button key={it.key} onClick={() => onPick(it.key)}
          className={`px-3 py-1.5 rounded-full text-sm font-semibold transition-colors ${it.key === active ? 'bg-slate-800 text-white' : 'bg-white border border-black text-slate-700 hover:bg-slate-50 hover:border-slate-400'}`}>
          {it.label}
        </button>
      ))}
    </div>
  )
}

// Leaderboard "Filter by": the live box and checklists, but each list is a dropdown that starts at
// All and shows what's picked under its label. Conference, or Section + Group: picking one side turns
// the other off (Kyle, 2026-11-06).
const F_CONFS = ['Big North', 'NJIC', 'Super Essex', 'Union County', 'Skyland', 'Shore', 'Colonial Valley', 'Cape-Atlantic']
const F_SECS = ['North I', 'North II', 'Central', 'South']
const F_GROUPS = ['Group 1', 'Group 2', 'Group 3', 'Group 4', 'Group 5', 'Non-Public A', 'Non-Public B']
function FilterDrop({ label, options, picked, setPicked, disabled, open, setOpen }: {
  label: string; options: string[]; picked: Set<string>; setPicked: (v: Set<string>) => void; disabled: boolean; open: boolean; setOpen: (v: boolean) => void
}) {
  const shown = picked.size === 0 ? 'All' : [...picked].join(', ')
  return (
    <div className={`flex-1 min-w-[160px] ${disabled ? 'opacity-40' : ''}`}>
      <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">{label}</span>
      <div className="mb-1 truncate text-xs font-semibold text-slate-800" title={shown}>{disabled ? 'Off' : shown}</div>
      <button type="button" disabled={disabled} onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 disabled:cursor-not-allowed">
        <span>{picked.size === 0 ? 'All' : `${picked.size} selected`}</span><span className="text-slate-400">{open ? '▴' : '▾'}</span>
      </button>
      {open && !disabled && (
        <div className="border border-t-0 border-slate-200 bg-white max-h-40 overflow-y-auto divide-y divide-slate-100">
          {options.map(o => (
            <label key={o} className="flex items-center gap-2 px-3 py-1.5 hover:bg-slate-50 cursor-pointer">
              <input type="checkbox" checked={picked.has(o)} className="accent-slate-800 shrink-0"
                onChange={() => { const n = new Set(picked); if (n.has(o)) n.delete(o); else n.add(o); setPicked(n) }} />
              <span className="text-xs text-slate-700">{o}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  )
}
function MockLbFilters() {
  const [c, setC] = useState<Set<string>>(new Set())
  const [sec, setSec] = useState<Set<string>>(new Set())
  const [g, setG] = useState<Set<string>>(new Set())
  const [open, setOpen] = useState<string | null>(null)
  const confOn = c.size > 0, sgOn = sec.size > 0 || g.size > 0
  const filtered = confOn || sgOn
  return (
    <div className="border border-slate-200 bg-slate-50 p-4">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Filter by</span>
        {filtered && <button onClick={() => { setC(new Set()); setSec(new Set()); setG(new Set()); setOpen(null) }} className="text-xs text-slate-400 hover:text-slate-700 underline">Reset — show all</button>}
      </div>
      <div className="flex flex-col sm:flex-row gap-4">
        <FilterDrop label="Conference" options={F_CONFS} picked={c} setPicked={setC} disabled={sgOn} open={open === 'c'} setOpen={v => setOpen(v ? 'c' : null)} />
        <FilterDrop label="Section" options={F_SECS} picked={sec} setPicked={setSec} disabled={confOn} open={open === 's'} setOpen={v => setOpen(v ? 's' : null)} />
        <FilterDrop label="Group" options={F_GROUPS} picked={g} setPicked={setG} disabled={confOn} open={open === 'g'} setOpen={v => setOpen(v ? 'g' : null)} />
      </div>
    </div>
  )
}

// Schedule controls: the live box (date, then filters, My Schools, Clear), but Conference, Group and
// Section are three dropdowns instead of checkboxes that open lists. Conference alone; Group and Section
// can be used together (Kyle, 2026-11-06).
function SortTable({ cols, rows }: { cols: string[]; rows: (string | number)[][] }) {
  const [sort, setSort] = useState<{ i: number; desc: boolean }>({ i: cols.length - 1, desc: true })
  const sorted = [...rows].sort((a, b) => { const x = a[sort.i], y = b[sort.i]; const d = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y)); return sort.desc ? -d : d })
  return (
    <div className="overflow-x-auto border border-black">
      <table className="w-full text-[13px]">
        <thead><tr className="bg-slate-900 text-white">
          <th className="px-3 py-1 text-left text-xs font-bold uppercase tracking-wide">#</th>
          {cols.map((c, i) => (
            <th key={c} className="px-3 py-1 text-left text-xs font-bold uppercase tracking-wide whitespace-nowrap">
              <button onClick={() => setSort(p => ({ i, desc: p.i === i ? !p.desc : true }))} className="uppercase hover:underline">{c}{sort.i === i ? (sort.desc ? ' ▾' : ' ▴') : ''}</button>
            </th>
          ))}
        </tr></thead>
        <tbody>{sorted.map((r, k) => <tr key={k} className={k % 2 ? 'bg-slate-50' : 'bg-white'}><td className="px-3 py-1">{k + 1}</td>{r.map((c, j) => <td key={j} className="px-3 py-1 whitespace-nowrap">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}

const TOURNAMENTS: Record<string, (string | number)[][]> = {
  December: [['12/19', 'Beast of the East', 'Univ. of Delaware', 64, 'Bergen Catholic'], ['12/27', 'Sam Cali Invitational', 'Brick', 24, 'Southern Regional'], ['12/29', 'Escape the Rock', 'Mount Olive', 32, 'Phillipsburg']],
  January: [['1/3', 'Holiday Classic', 'Pope John', 16, 'Delbarton'], ['1/10', 'Morris County', 'Morristown', 18, 'Delbarton'], ['1/17', 'Sussex County', 'High Point', 12, 'Kittatinny']],
  February: [['2/7', 'Hunterdon County', 'Hunterdon Central', 10, 'Hunterdon Central'], ['2/14', 'Bergen County', 'Ridgewood', 30, 'Bergen Catholic']],
}

// Jamborees (Kyle 2026-11-11): their own tab beside Tournaments, same month tabs. The top team is the one with
// the most team points by standard dual scoring across its pairings (record = its pairings won-lost-tied).
// Girls only (the boys have no jamborees, so no tab). Girls 2025-26 figures from the jamboree pairings.
const JAMBOREES: Record<string, (string | number)[][]> = {
  December: [['12/12', 'Del Val Kickoff', 3, 'Robbinsville / Delaware Valley (tie)', 36, '1-1'], ['12/13', 'Opening Jamboree', 7, 'Lawrence', 93, '4-1-1'], ['12/15', 'Montville Jam', 9, 'East Brunswick', 176, '3-3-2'], ['12/20', 'Freehold Boro Jamboree', 7, 'Freehold Borough', 76, '3-3'], ['12/28', 'Hillsborough Holiday Brawl', 25, 'Rancocas Valley', 143, '13-4-1'], ['12/29', 'Duals for Danny', 6, 'Lawrence', 107, '4-0']],
  January: [['1/10', 'Dover Jamboree', 3, 'Union', 54, '1-0-1'], ['1/12', 'Parsippany Hills Mini Jam', 11, 'Parsippany Hills', 102, '3-2-1'], ['1/14', 'John P. Stevens Multi-Dual', 8, 'Middlesex-Dunellen', 50, '3-1-1'], ['1/16', 'Jack Welch', 6, 'Cinnaminson', 61, '2-2']],
  February: [['2/1', 'Bound Brook Lady Crusaders Jamboree', 41, 'Kingsway', 105, '13-6-1'], ['2/1', 'Passaic County Jamboree', 30, 'Clifton', 108, '7-6-3'], ['2/6', 'Middlesex Jamboree', 8, 'North Plainfield', 93, '3-2-1'], ['2/7', 'Howell Jamboree', 43, 'Howell', 166, '14-15-3'], ['2/20', 'Nutley Jamboree', 9, 'Parsippany Hills', 120, '3-4-1'], ['2/21', 'Lakewood Jamboree', 18, 'Delran', 151, '8-4']],
}

// Previews of live pages with new parts switched on (Kyle 2026-11-13; all live 2026-11-14): the real school profile (Trophy Case) and
// wrestler profile (2026 Offseason table, match order), rendered on the server, and the Insight Off-Season board
export type MockPreviews = {
  // the newest 7 Things edition that is out, per side (as the live home page reads it)
  sevenThings?: { M: PublicEdition | null; F: PublicEdition | null }
  matchCard?: { M: ReactNode; F: ReactNode }
  dualResult?: { M: ReactNode; F: ReactNode }
  offseason: { M: OffseasonBoardData | null; F: OffseasonBoardData | null }
  school: { M: ReactNode; F: ReactNode }
  wrestler: { M: ReactNode; F: ReactNode }
  // College (Kyle 2026-11-17), not live: the college list (both sides, a tab per level), one college's page and a wrestler with college years (boys)
  college?: { list: ReactNode; girlsList: ReactNode; page: ReactNode; wrestler: ReactNode }
  // Tournament page with the memorial section (Kyle 2026-11-28, mock first): shown only when the tournament is marked a
  // memorial and has a write-up or photo; otherwise the page is the standard one
  tournament?: { M: ReactNode; F: ReactNode }
  // World stage (Kyle 2026-11-30, mock first): Insight · World Stage list and a profile with the Team USA banner (boys)
  world?: { list: ReactNode; wrestler: ReactNode }
  // Conference and section/group pages (Kyle 2026-12-04, mock first): the real pages, opened from the Standings tiles
  conference?: { M: ReactNode; F: ReactNode }
  group?: { M: ReactNode; F: ReactNode }
}

// the Standings tiles open the real conference / group page in the mock (a reload: the page is built on the server)
const CONF_SLUG: Record<string, string> = {
  'Big North': 'big-north-conference', NJIC: 'north-jersey-interscholastic-conference', 'Super Essex': 'super-essex-conference',
  'Union County': 'union-county-interscholastic-athletic-conference', Skyland: 'skyland-conference', Shore: 'shore-conference',
  'Colonial Valley': 'colonial-valley-conference', 'Cape-Atlantic': 'cape-atlantic-league',
}
function openMock(params: Record<string, string>) {
  const q = new URLSearchParams(window.location.search)
  for (const k of ['tab', 'lbs', 'side', 'cat', 'wt', 'sort', 'n']) q.delete(k)
  for (const [k, v] of Object.entries(params)) q.set(k, v)
  window.location.href = `/admin/aesthetic?${q.toString()}`
}

const SPONSOR_DEMO = demoFeed(['A school’s sponsor', 'Another school’s sponsor'])
export function MockSite({ look, aboutRows = [], previews }: { look: MockLook; aboutRows?: CalendarRow[]; previews?: MockPreviews }) {
  const [page, setPage] = useState<Page>('home')   // opens on the home page, as the site does (Kyle 2026-12-06)
  const [sponsorDemo, setSponsorDemo] = useState(true)
  // signed in as a parent who scores for a team (Kyle 2026-12-11): the Live Scoring tab first, as live
  const [asParent, setAsParent] = useState(false)
  // the parent click-through (Kyle 2026-12-14): approval email → the site's pop-up → the course → Accept → home, with
  // Live Scoring joining this header. flow = the screen they're on; joinNew = the tab just joined (animation + note)
  const [flow, setFlow] = useState<null | 'email' | 'popup' | 'course'>(null)
  const [joinNew, setJoinNew] = useState(false)
  const startFlow = () => { setAsParent(false); setJoinNew(false); setPage('home'); setMenu(null); setFlow('email') }
  // ?page=wrestler (etc.) opens the mock on that page (Kyle 2026-11-29: couldn't find the career board)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('page')
    if (q && previews && ['tournament', 'conference', 'group', 'wrestler', 'school'].includes(q)) setPage(q as Page)
    if (new URLSearchParams(window.location.search).get('gender') === 'girls') setGirls(true)
  }, [previews])
  const [girls, setGirls] = useState(false)
  // the one thing waiting on Kyle (2026-12-07): the 7 Things card as a From Yesterday edition — the sample built from the
  // real Dec 7 boys results (src/components/site/rankings/sevenThingsSample.ts) in the preseason card's place. Everything
  // else on the bar went live and came off ("clear the top of the aesthetic tool")
  // H2H Teams (Kyle 2026-12-07) — live the same day; the mock's H2H page keeps the tabs as the site has them
  const [h2hTab, setH2hTab] = useState<'wrestlers' | 'teams'>('wrestlers')
  // the 7 Things card as live: this side's newest edition that is out (the mock had the Preseason card since 12-08)
  const sevenEd: PublicEdition | null = previews?.sevenThings?.[girls ? 'F' : 'M'] ?? null
  const [menu, setMenu] = useState<string | null>(null)
  const [standView, setStandView] = useState('group')
  const [lbSide, setLbSide] = useState('individual')
  const [lbCat, setLbCat] = useState('wins')
  const [month, setMonth] = useState('December')
  const [eventKind, setEventKind] = useState<'tournaments' | 'jamborees'>('tournaments')
  const [regionNum, setRegionNum] = useState(2)
  const [districtNum, setDistrictNum] = useState(5)
  const [teamGroup, setTeamGroup] = useState('')
  const [insightTab, setInsightTab] = useState('Daily Report')
  const reportTab = '7 Things'
  // the home cards as they are live (the sample views — signed out, playing, winner … — came off with the bar, 2026-12-07)
  const fanView: DemoView = 'live'
  const [homeView, setHomeView] = useState<'desktop' | 'mobile'>('desktop')   // the home page mock: phone width too
  const [teamSection, setTeamSection] = useState('')
  const P = girls ? 'Girls' : 'Boys'
  const tile = (r: number) => (girls ? look.girlsTile(r) : look.boysTile(r))
  const accent = tile(girls ? 3 : 7)          // weight, conference and State buttons: boys region 7, girls region 3
  const nRegions = girls ? 4 : 8, nDistricts = girls ? 12 : 32
  const regionOfDistrict = girls ? girlsRegionOfDistrict : boysRegionOfDistrict
  const weights = girls ? GIRLS_WEIGHTS : BOYS_WEIGHTS
  const grid = (tiles: NumberTile[], scale = 1, opts: { minWidth?: number; groupSize?: number; center?: boolean } = {}) => (
    <NumberTileGrid tiles={tiles} fontFamily={look.fontFamily} size={Math.round(look.size * scale)} radius={look.radius} border={look.border}
      minWidth={opts.minWidth ?? Math.round(look.size * scale)} groupSize={opts.groupSize} center={opts.center} />
  )
  const regionTiles: NumberTile[] = Array.from({ length: nRegions }, (_, i) => ({ key: i + 1, label: String(i + 1), ...tile(i + 1), onClick: () => { setRegionNum(i + 1); setPage('region') } }))
  const districtTiles: NumberTile[] = Array.from({ length: nDistricts }, (_, i) => ({ key: i + 1, label: String(i + 1), ...tile(regionOfDistrict(i + 1)), onClick: () => { setDistrictNum(i + 1); setPage('district') } }))
  const weightTiles: NumberTile[] = weights.map(w => ({ key: w, label: String(w), ...accent }))
  const sections = girls ? ['North', 'South', 'Non-Team'] : ['North I', 'North II', 'Central', 'South']
  const standTiles: NumberTile[] = standView === 'group'
    ? sections.flatMap((sec, si) => (girls ? [''] : ['G1', 'G2', 'G3', 'G4', 'G5']).map(g => ({ key: `${sec}${g}`, label: g ? `${sec} ${g}` : sec, ...tile(si + 1),
        onClick: girls ? undefined : () => openMock({ page: 'group', gender: 'boys', sg: `${sec.toLowerCase().replace(/\s+/g, '-')}/group-${g.slice(1)}` }) })))
    : ['Big North', 'NJIC', 'Super Essex', 'Union County', 'Skyland', 'Shore', 'Colonial Valley', 'Cape-Atlantic'].map(c => ({ key: c, label: c, ...accent,
        onClick: () => openMock({ page: 'conference', gender: girls ? 'girls' : 'boys', cf: CONF_SLUG[c] }) }))
  // pages that span seasons (Head to Head) have no season picker
  const header = (title: string, key: SummaryKey, tabs?: ReactNode, noPicker = false) => (
    <SitePageHeader title={title} picker={noPicker ? undefined : <SeasonPick />} summary={look.summaries[key]} tabs={tabs} showLogo={look.showLogo} titleFontFamily={look.titleFontFamily} titleSize={look.titleSize} />
  )
  const cats = lbSide === 'team'
    ? [['wins', 'Dual Wins'], ['pp', 'Power Points'], ['bonus', 'Bonus %']]
    : [['wins', 'Wins'], ['pins', 'Pins'], ['tf', 'Tech Falls'], ['bonus', 'Bonus %'], ['fast', 'Fastest Pin']]

  const body: Record<Page, ReactNode> = {
    main: (
      // the main home page (matwhizzer.com), as live: the logo animation, then Boys / Girls. The header logo lands here
      <section className="flex flex-col items-center gap-6 py-12">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/Mat Whizzer Logo Navy - No Outline.png" alt="" className="h-40 w-auto" />
        <p className="text-xs text-slate-400">(the logo animation plays here)</p>
        <div className="flex gap-4">
          <button onClick={() => { setGirls(false); setPage('home') }} className="bg-blue-600 px-8 py-3 font-bold text-white">Boys</button>
          <button onClick={() => { setGirls(true); setPage('home') }} className="bg-rose-800 px-8 py-3 font-bold text-white">Girls</button>
        </div>
      </section>
    ),
    home: (
      // the side's home page as it is live (the score ticker sits in the header above), with the new sections waiting on
      // Kyle (2026-12-06): today's poll beside 7 Things (under it on a phone) and My Schools / My Wrestlers under 7 Things.
      // (the Home Video section came off the mock home page, Kyle 2026-12-06)
      <div className="space-y-10">
        <div>
          <div className="mb-4 flex justify-center gap-1 text-xs">
            {(['desktop', 'mobile'] as const).map(v => <button key={v} onClick={() => setHomeView(v)} className={`border px-2.5 py-0.5 font-semibold ${homeView === v ? 'border-black bg-black text-white' : 'border-slate-300 bg-white text-slate-600'}`}>{v === 'desktop' ? 'Desktop' : 'Mobile (390)'}</button>)}
          </div>
          {homeView === 'desktop'
            ? <HomeTop gender={girls ? 'F' : 'M'} font={look.fontFamily} next challenge view={fanView} edition={sevenEd} />
            : <div className="flex justify-center bg-slate-100 py-6"><div className="w-[390px] border-[10px] border-slate-900 bg-white p-3"><HomeTop gender={girls ? 'F' : 'M'} mobile font={look.fontFamily} next challenge view={fanView} edition={sevenEd} /></div></div>}
        </div>
      </div>
    ),
    // the live Scores page itself (Kyle 2026-12-06: the mock reflects the live site); the ranks version is its own link
    schedule: <ScheduleClient key={`s${girls ? 'F' : 'M'}`} gender={girls ? 'F' : 'M'} preview={{ splitTables: true, groups: true, ranks: true, yourSchools: true, results: true }} />,   // results: Final / Scheduled duals, winner over loser (live 2026-12-07)
    standings: <>
      {header(`${P} Standings`, 'standings',
        <SiteTabs items={[['group', 'Group'], ['conference', 'Conference']].map(([k, l]) => ({ key: k, label: l, onClick: () => setStandView(k) }))} active={standView} />)}
      {grid(standTiles, 0.7, { minWidth: 120 })}
      <Section title={standView === 'group' ? (girls ? 'North' : 'North I Group 5') : 'Big North'}><Table cols={['#', 'School', 'W-L', 'PP']} rows={[[1, 'Phillipsburg', '18-2', '64.2'], [2, 'Hunterdon Central', '15-4', '58.9'], [3, 'Ridgewood', '14-6', '55.1']]} /></Section>
    </>,
    leaderboards: <>
      {header(`${P} Leaders`, 'leaderboards',
        <>
          <SiteTabs items={[['individual', 'Individual'], ['team', 'Team']].map(([k, l]) => ({ key: k, label: l, onClick: () => { setLbSide(k); setLbCat('wins') } }))} active={lbSide} />
          <SiteTabs level={2} items={cats.map(([k, l]) => ({ key: k, label: l, onClick: () => setLbCat(k) }))} active={lbCat} />
        </>)}
      <div className="mt-3"><MockLbFilters /></div>
      <div className="pt-3">
        {lbSide === 'team'
          ? <SortTable cols={['School', 'W-L', 'PP']} rows={[['Bergen Catholic', '18-0', 64.2], ['St Joseph Regional', '16-2', 61.9], ['Delbarton', '15-3', 58.0]]} />
          : <SortTable cols={['Wrestler', 'School', 'Wt', 'W']} rows={[['Cristian Alvarez', 'St Joseph Regional', 285, 40], ['Nick Clayton', 'High Point', 150, 38], ['Luke Geleta', 'Phillipsburg', 144, 37]]} />}
      </div>
    </>,
    tournaments: <>
      {header(`${P} Tournaments`, 'tournaments',
        <>
          {girls && <SiteTabs items={[['tournaments', 'Tournaments'], ['jamborees', 'Jamborees']].map(([k, l]) => ({ key: k, label: l, onClick: () => setEventKind(k as 'tournaments' | 'jamborees') }))} active={eventKind} />}
          <SiteTabs level={girls ? 2 : 1} items={Object.keys(girls && eventKind === 'jamborees' ? JAMBOREES : TOURNAMENTS).map(m => ({ key: m, label: m, onClick: () => setMonth(m) }))} active={month} />
        </>)}
      {girls && eventKind === 'jamborees'
        ? <div className="pt-2"><Table cols={['Date', 'Jamboree', 'Teams', 'Top Team', 'Pts', 'Record']} rows={JAMBOREES[month] ?? []} /></div>
        : <div className="pt-2"><Table cols={['Date', 'Tournament', 'Host', 'Teams', 'Winner']} rows={TOURNAMENTS[month]} /></div>}
    </>,
    'ps-team': <>
      {header(`${P} Team Post Season`, 'ps-team',
        <>
          {!girls && <SiteTabs items={TEAM_GROUPS.map(g => ({ key: g, label: g, onClick: () => { setTeamGroup(t => (t === g ? '' : g)); setTeamSection('') } }))} active={teamGroup} />}
          <SiteTabs level={girls ? 1 : 2} items={(girls ? ['North', 'South'] : teamGroup === 'Non-Public' ? ['A', 'B'] : sections).map(sec => ({ key: sec, label: sec, onClick: () => setTeamSection(t => (t === sec ? '' : sec)) }))} active={teamSection} />
        </>)}
      <p className="text-xs text-slate-500">Click a {girls ? 'section' : 'group, a section, or one of each'} (click again to clear). Showing: <span className="font-semibold text-slate-800">{[girls ? '' : teamGroup, teamSection].filter(Boolean).join(' · ') || 'everything'}</span></p>
      <Section title={[girls ? '' : teamGroup, teamSection].filter(Boolean).join(' · ') || 'All brackets'}><Table cols={['Seed', 'School', 'Rd 1', 'Semi', 'Final']} rows={[[1, 'Phillipsburg', 'W 42-21', 'W 35-30', 'W 31-28'], [2, 'Hunterdon Central', 'W 50-12', 'W 33-27', 'L 28-31']]} /></Section>
    </>,
    'ps-individual': <>
      {header(`${P} Individual Post Season`, 'ps-individual')}
      {/* the tournament buttons first (Kyle), then the live order */}
      <section>{grid([{ key: 'state', label: `${P} State Tournament →`, ...accent, onClick: () => setPage('state') }], 0.8, { minWidth: 280, center: true })}</section>
      <Section title="Regions" center>{grid(regionTiles, 1, { groupSize: 4, center: true })}</Section>
      <Section title="Districts" center>{grid(districtTiles, 0.75, { groupSize: girls ? 3 : 4, center: true })}</Section>
      <Section title="State Champions"><Table cols={['Wt', 'Wrestler', 'School']} rows={[[106, 'Thomas Blewett, Jr', 'Middletown North'], [113, 'Charles Esposito, Sr', 'St Joseph Regional'], [120, 'Johnathon McGinty, Sr', 'St Joseph Regional']]} /></Section>
      <Section title="On the Podium"><p className="mb-3 text-xs text-slate-500">Schools ranked by wrestlers finishing 1st–8th at States. Click a school for its placers.</p><PodiumTable /></Section>
      <Section title="Team Point Leaders"><Table cols={['#', 'School', 'Dist', 'Reg', 'State', 'Total']} rows={[[1, 'Bergen Catholic', 345.5, 210, 168, 723.5], [2, 'Delbarton', 290, 198, 120, 608]]} /></Section>
    </>,
    region: <>
      {header(`${P} Region ${regionNum}`, 'region')}
      <Pills items={Array.from({ length: nRegions }, (_, i) => ({ key: i + 1, label: `R${i + 1}` }))} active={regionNum} onPick={setRegionNum} />
      <div className="mt-6">{grid(weightTiles, 0.7)}</div>
      <Section title="Team Scores"><Table cols={['#', 'School', 'Points']} rows={[[1, 'St Joseph Regional', 250], [2, 'Bergen Catholic', 214.5], [3, 'Delbarton', 160]]} /></Section>
    </>,
    district: <>
      {header(`${P} District ${districtNum}`, 'district')}
      <Pills items={Array.from({ length: nDistricts }, (_, i) => ({ key: i + 1, label: `D${i + 1}` }))} active={districtNum} onPick={setDistrictNum} />
      <div className="mt-6">{grid(weightTiles, 0.7)}</div>
      <Section title="Team Scores"><Table cols={['#', 'School', 'Points']} rows={[[1, 'Phillipsburg', 258], [2, 'Hunterdon Central', 201], [3, 'Voorhees', 140]]} /></Section>
    </>,
    state: <>
      {header(`${P} State Tournament`, 'state')}
      {grid(weightTiles, 0.7)}
      <Section title="On the Podium"><PodiumTable /></Section>
      <Section title="State Placewinners"><Table cols={['Wt', 'Champion', 'Runner-up', '3rd', '4th']} rows={[[106, 'Blewett', 'Burke', 'Ruane', 'Daly'], [113, 'Esposito', 'Szamreta', 'Sipper', 'Reyes']]} /></Section>
    </>,
    // H2H as live, with Wrestlers → Current | All Time and Teams by season (Kyle 2026-12-10, mock first)
    // H2H as live; the team faceoff's match-result-card header waiting on Kyle (2026-12-10), shown in a phone frame first
    h2h: previews ? <div className="-mx-4 -my-8 sm:-mx-8">
      <div className="py-6">
        <p className="mb-2 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">On a phone (the change: Teams → pick two schools and a past season)</p>
        <div className="mx-auto w-[406px] rounded-[2.5rem] border-8 border-slate-900 bg-slate-900 shadow-xl">
          <iframe key={girls ? 'F' : 'M'} src={`/mock-frame/h2h?g=${girls ? 'F' : 'M'}`} title="Head to Head on a phone" className="block h-[844px] w-[390px] rounded-[2rem] bg-white" />
        </div>
        <p className="mb-2 mt-8 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">On a computer</p>
      </div>
      <H2HPage key={girls ? 'F' : 'M'} gender={girls ? 'F' : 'M'} preview={{ allTime: true, teamSeasons: true, teamHeader: true }} /></div> : <>
      {header(`${P} Head to Head`, 'h2h', previews ? <SiteTabs items={[{ key: 'wrestlers', label: 'Wrestlers', onClick: () => setH2hTab('wrestlers') }, { key: 'teams', label: 'Teams', onClick: () => setH2hTab('teams') }]} active={h2hTab} /> : undefined, true)}
      {previews && h2hTab === 'teams' ? <TeamH2H key={girls ? 'F' : 'M'} gender={girls ? 'F' : 'M'} /> : <>
        <div className="grid gap-3 sm:grid-cols-2">{['Wrestler 1', 'Wrestler 2'].map(p => <input key={p} placeholder={p} className="border border-slate-300 px-3 py-2 text-sm" />)}</div>
        <Section title="Common Opponents"><Table cols={['Opponent', 'Wrestler 1', 'Wrestler 2']} rows={[['Nick Clayton', 'W Dec 7-6', 'L MD 13-4'], ['Luke Geleta', 'L Fall 3:10', 'W Dec 2-1']]} /></Section>
      </>}
    </>,
    about: <>
      {/* Insight (was About): five tabs; Daily Report is the 7 Things (2026-12-08: its two tabs came off, as on the live site) */}
      {header(`${P} Insight`, 'about', <>
        <SiteTabs items={INSIGHT_TABS.map(k => ({ key: k, label: k, onClick: () => setInsightTab(k) }))} active={insightTab} />
      </>, true)}
      {insightTab === 'World Stage' && previews?.world
        ? (girls ? <section className="border border-slate-200 bg-slate-50 px-6 py-12 text-center"><p className="text-sm text-slate-600">Women&apos;s freestyle isn&apos;t set up yet.</p></section> : previews.world.list)
        : insightTab === 'Collegiate' && previews?.college
        ? (girls ? previews.college.girlsList : previews.college.list)
        : insightTab === 'Rankings'
        ? <InsightRankings gender={girls ? 'F' : 'M'} />   // live 2026-12-06; the wrestler drop-down live 2026-12-13
        : insightTab === 'Polls'
        ? <div className="max-w-xl"><PollCard empty="No poll today." gender={girls ? 'F' : 'M'} /></div>   // not live yet (the Polls page)
        : insightTab === 'Off-Season' && previews
        ? <OffseasonBoard data={girls ? previews.offseason.F : previews.offseason.M} side={girls ? 'girls' : 'boys'} />
        : insightTab === 'About'
        // About for this side only (Kyle 2026-11-11): its own NJSIAA calendar for the coming season and its own
        // 2026-27 rule documents. The live About still shows the boys calendar and documents on both sides.
        ? <AboutClient embedded calendarRows={aboutRows} rowCount={aboutRows.length} side={girls ? 'girls' : 'boys'} docs={girls ? GIRLS_DOCS_2027 : BOYS_DOCS_2027} />
        : <section className="border border-slate-200 bg-slate-50 px-6 py-12 text-center"><p className="text-xs font-bold uppercase tracking-widest text-slate-400">Coming soon</p><p className="mt-2 text-sm text-slate-600">{insightTab === 'Daily Report' ? reportTab : insightTab} is on its way.</p></section>}
    </>,
    // the live pages themselves (not copies), with the new parts on; links inside them go to the live site
    school: previews ? (girls ? previews.school.F : previews.school.M) : null,
    wrestler: previews ? (girls ? previews.wrestler.F : previews.wrestler.M) : null,
    colleges: previews?.college ? <div className="-my-10">{girls ? previews.college.girlsList : previews.college.list}</div> : null,
    college: previews?.college && !girls ? <div className="-my-10">{previews.college.page}</div> : null,
    'college-wrestler': previews?.college && !girls ? previews.college.wrestler : null,
    'world-wrestler': previews?.world && !girls ? previews.world.wrestler : null,
    'live-scoring': <MockParentScoring />,
    // sign-ups, approvals and prizes: the emails, pop-ups and menu demo people get (Kyle 2026-12-14)
    'access': <MockAccess girls={girls} />,
    // the rankings hover on a match card (Kyle 2026-12-10, mock first): this side's next scheduled dual
    // the finished dual's flatter header (Kyle 2026-12-10, mock first)
    'dual-result': previews?.dualResult ? ((girls ? previews.dualResult.F : previews.dualResult.M) ?? <p className="text-sm text-slate-500">No wrestled dual yet.</p>) : null,
    'match-card': previews?.matchCard ? ((girls ? previews.matchCard.F : previews.matchCard.M) ?? <p className="text-sm text-slate-500">No scheduled dual ahead.</p>) : null,
    tournament: previews?.tournament ? (girls ? previews.tournament.F : previews.tournament.M) : null,
    conference: previews?.conference ? <div className="-mx-4 sm:-mx-8 -mt-8">{girls ? previews.conference.F : previews.conference.M}</div> : null,
    group: previews?.group ? <div className="-mx-4 sm:-mx-8 -mt-8">{girls ? previews.group.F : previews.group.M}</div> : null,
  }

  const proposed = look.headerLayout === 'proposed'
  const hamburger = (
    <button className="flex items-center gap-1.5 text-sm text-slate-300 hover:text-white transition-colors px-2 py-1 rounded-none hover:bg-white/10">
      <span className="w-7 h-7 rounded-none bg-white/20 flex items-center justify-center">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" /></svg>
      </span>
      {!proposed && <span className="hidden sm:inline text-sm">admin</span>}
    </button>
  )
  const genderToggle = (
    <div className="flex border border-white/30 flex-shrink-0">
      <button onClick={() => { setGirls(false); setRegionNum(1); setDistrictNum(1); setPage('home'); setMenu(null) }} className={`px-4 py-1 text-xs font-bold tracking-wide transition-colors ${!girls ? 'bg-white text-slate-900' : 'text-white/60 hover:text-white hover:bg-white/10'}`}>Boys</button>
      <button onClick={() => { setGirls(true); setRegionNum(1); setDistrictNum(1); setPage('home'); setMenu(null) }} className={`px-4 py-1 text-xs font-bold tracking-wide transition-colors border-l border-white/30 ${girls ? 'bg-rose-200 text-rose-900' : 'text-white/60 hover:text-white hover:bg-white/10'}`}>Girls</button>
    </div>
  )

  return (
    <div className="border border-black">
      {/* the public header, copied from src/components/HeaderNav.tsx (logo + account menu, nav row, search row).
          Proposed changes live behind look.headerLayout. Boys / Girls always go to that side's home page, even
          from the side you're on; the logo goes to the main home page (Kyle, 2026-11-07). */}
      <header className={girls ? 'bg-rose-900' : 'bg-slate-900'}>
        <div className={`px-4 py-2 flex items-center border-b border-black/30 ${proposed ? 'gap-2' : 'justify-between'}`}>
          {proposed && hamburger}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <div className="inline-flex flex-col cursor-pointer" onClick={() => { setPage('main'); setMenu(null) }}>
            <img src="/images/Mat Whizzer Header Logo.png" alt="Mat Whizzer" className="h-10 w-auto" />
            {/* the tagline (Kyle 2026-12-04, live): 20px, spaced to the logo's width (253px at h-10), one line */}
            <div className="h-px bg-white/80 mt-1 mb-[3px]" />
            <span className={`${bebas.className} block whitespace-nowrap leading-none text-white/80`} style={{ fontSize: 20, letterSpacing: '3.2px', marginRight: '-3.2px' }}>Tracking NJSIAA Wrestling</span>
          </div>
          {!proposed && hamburger}
        </div>
        {joinNew && <><LiveScoringJoinStyle /><LiveScoringJoinNote onClose={() => setJoinNew(false)} /></>}
        <div className={`${girls ? 'bg-rose-800' : 'bg-slate-800'} border-b border-black overflow-x-auto sm:overflow-visible`}>
          <div className="flex items-center gap-0.5 px-3 py-1.5 whitespace-nowrap min-w-max w-full">
            {(asParent ? [{ key: 'live-scoring' as Page, label: 'Live Scoring' }, ...NAV] : NAV).map(n => {
              const active = n.key === 'postseason' ? ['ps-team', 'ps-individual', 'region', 'district', 'state'].includes(page) : page === n.key
              const cls = `px-3 py-1 text-sm transition-colors rounded-none ${active ? 'text-white font-semibold underline underline-offset-4' : 'text-white/70 hover:text-white hover:bg-white/10'}`
              if (!n.menu) return <button key={n.key} onClick={() => { setPage(n.key as Page); setMenu(null) }} className={`${cls} ${joinNew && n.key === 'live-scoring' ? JOIN_CLASS : ''}`}><JoinLabel on={joinNew && n.key === 'live-scoring'}>{n.label}</JoinLabel></button>
              return (
                <div key={n.key} className="relative" onMouseEnter={() => setMenu(n.key)} onMouseLeave={() => setMenu(null)}>
                  <button onClick={() => (n.menuOnly ? setMenu(m => (m === n.key ? null : n.key)) : (setPage(n.key as Page), setMenu(null)))} className={cls}>
                    {n.label}{n.menuOnly && <> <span className="text-[10px]">▾</span></>}
                  </button>
                  {menu === n.key && (
                    <div className="absolute left-0 top-full pt-1.5 z-50">
                      <div className={`w-44 rounded-none border border-black overflow-hidden ${girls ? 'bg-rose-800 border-rose-700' : 'bg-slate-800 border-slate-700'}`}>
                        {n.menu.map(m => <button key={m.label} onClick={() => { setPage(m.key); if (m.view && m.key === 'about') setInsightTab(m.view); else if (m.view) setStandView(m.view); setMenu(null) }} className={`block w-full text-left px-4 py-2 text-sm text-slate-100 ${girls ? 'hover:bg-rose-700' : 'hover:bg-slate-700'} hover:text-white transition-colors`}>{m.label}</button>)}
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
            {!proposed && <div className="ml-auto">{genderToggle}</div>}
          </div>
        </div>
        <div className={`${girls ? 'bg-rose-800' : 'bg-slate-800'} border-b border-black/60`}>
          <div className={`px-4 py-1 ${proposed ? 'flex items-center gap-2' : ''}`}>
            {proposed && genderToggle}
            <div className={`relative ${proposed ? 'min-w-0 flex-1 max-w-lg' : 'w-full max-w-lg'}`}>
              <input type="text" placeholder="Search wrestlers or schools…" autoComplete="off" className="w-full border border-slate-300 rounded-none px-4 py-1.5 text-sm shadow-none bg-white text-slate-900 placeholder-slate-400" />
            </div>
          </div>
        </div>
        {/* the score ticker in the header, as on the live site (Kyle 2026-12-06) */}
        {previews && <ScoreTicker key={girls ? 'F' : 'M'} gender={girls ? 'F' : 'M'} showRanks mine tournaments />}
      </header>
      {/* the "Not live yet:" bar: a link to each mock waiting on Kyle (Kyle 2026-12-09: "the aesthetic tool is also supposed
          to have a link under the score card showing me how to visit the updated change"); off the bar once it's live.
          */}
      <div className="bg-amber-50 border-b border-amber-200 px-4 py-1.5 text-xs text-slate-700 flex flex-wrap items-center gap-x-3">
        <span className="font-semibold text-amber-900">Not live yet:</span>
        {/* The 7 Things Hub email button came off this bar 2026-12-15 (Kyle: the email list is on hold) */}
        <button onClick={() => setSponsorDemo(v => !v)} className={`border px-2.5 py-0.5 font-semibold ${sponsorDemo ? 'border-amber-700 bg-amber-700 text-white' : 'border-amber-700 bg-white text-amber-900'}`}>Sponsor banner (sample sponsors, 4-second turns): {sponsorDemo ? 'showing' : 'hidden'}</button>
        <a href="/admin/sponsor-banners" className="underline text-blue-700">Sponsor Banners control center</a>
        <a href="/schoolaccess/sponsors" className="underline text-blue-700">The schools’ Sponsor Banners page (demo)</a>
      </div>
      {/* who's looking (Kyle 2026-12-11): a parent scorer gets the Live Scoring tab, first */}
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-slate-50 px-4 py-1.5 text-xs text-slate-700">
        <span className="font-semibold">Signed in as:</span>
        <label className="flex items-center gap-1"><input type="radio" checked={!asParent} onChange={() => { setAsParent(false); setJoinNew(false); setFlow(null); if (page === 'live-scoring') setPage('home') }} />A fan</label>
        <label className="flex items-center gap-1"><input type="radio" checked={asParent} onChange={() => { setAsParent(true); setPage('live-scoring') }} />A parent who scores (live 12-11)</label>
        <button onClick={startFlow} className={`ml-2 border px-2.5 py-0.5 font-semibold ${flow ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-emerald-700 bg-white text-emerald-800'}`}>▶ A parent just approved: click through it (live 12-14)</button>
        <button onClick={() => { setFlow(null); setAsParent(false); setPage('access') }} className={`ml-2 border px-2.5 py-0.5 font-semibold ${page === 'access' ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-400 bg-white text-slate-800'}`}>Approvals &amp; prizes: emails, pop-ups, menu demo (live 12-14)</button>
      </div>
      {/* Home Page Banner (Kyle 2026-12-09, mock first): this side's live banners take turns, one per visit */}
      {previews && page === 'home' && <HomeBanner />}
      {/* Sponsor banner (Kyle 2026-12-15, mock first; src/lib/sponsorPages.ts): made-up sponsors at 4 seconds a turn so the
          order shows (school, school, Whizzer, school, school, Whizzer). Under the home bar on the home page. */}
      {sponsorDemo && !flow && <div className="bg-white"><SponsorBanner page="home" demo={SPONSOR_DEMO} /></div>}
      {/* the click-through's place on the way (each screen is clicked through as the parent would) */}
      {(flow || joinNew) && (
        <div className="flex flex-wrap items-center gap-2 border-b border-emerald-200 bg-emerald-50 px-4 py-1.5 text-xs text-emerald-900">
          <b>Click-through:</b>
          {(['1 Approval email', '2 Pop-up on the site', '3 Whizzer Scoring 101', '4 Accept scoring access', '5 Live Scoring joins the menu'] as const).map((l, n) => { const on = flow === 'email' ? 0 : flow === 'popup' ? 1 : flow === 'course' ? 2 : 4; return <span key={l} className={n === on || (on === 2 && n === 3) ? 'bg-emerald-700 px-1.5 py-0.5 font-semibold text-white' : n < on ? 'text-emerald-700' : 'text-slate-400'}>{l}</span> })}
          <button onClick={startFlow} className="ml-auto underline">Start over</button>
        </div>
      )}
      {(flow === 'email' || flow === 'popup') && <ParentFlowOverlay step={flow} girls={girls} onNext={() => setFlow(flow === 'email' ? 'popup' : 'course')} onClose={() => setFlow(null)} />}
      {flow === 'course'
        ? <div className="bg-slate-100 text-slate-900"><ScoreCourse preview={{ onAccept: () => { setFlow(null); setAsParent(true); setPage('home'); setJoinNew(true); window.scrollTo({ top: 0, behavior: 'smooth' }) } }} /></div>
        : <div className="bg-white px-4 sm:px-8 py-8">{body[page]}</div>}
    </div>
  )
}

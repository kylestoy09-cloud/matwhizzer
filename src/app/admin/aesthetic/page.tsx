import { AdminBackButton } from '@/app/admin/AdminBackButton'
import { AestheticClient } from './AestheticClient'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getSeasons } from '@/lib/seasons-server'
import type { CalendarRow } from '@/app/(site)/about/AboutClient'
import { SchoolProfileCore } from '@/app/(site)/schools/_shared/SchoolProfileCore'
import { WrestlerProfileCore } from '@/app/(site)/wrestler/_shared/WrestlerProfileCore'
import { buildOffseasonBoard } from '@/lib/offseasonPublic'
import { CollegeListCore, CollegePageCore } from '@/components/site/CollegePages'
import { loadTournamentBrackets } from '@/lib/tournamentBrackets'
import { TournamentPageCore } from '@/app/(site)/tournaments/_shared/TournamentPageCore'
import { WorldListCore } from '@/components/site/WorldProfile'
import { worldNjRoster } from '@/lib/world/career'
import { MatchCardCore } from '@/app/(site)/meets/_shared/MatchCardCore'
import { listScheduledCards } from '@/lib/matchCardSchedule'

export const dynamic = 'force-dynamic'

// The new pages in the mock (Kyle 2026-11-13) open on these until another is picked: Paulsboro and DePaul Catholic
// (Trophy Case); Cameron Sontz and Elle Changaris (on the Off-Season board)
// College (Kyle 2026-11-17, mock first): Rutgers (91) and Anthony Ashnault
// Career board (Kyle 2026-11-29, mock first): graduates get career totals, every profile a district/region/state medal row
// Brackets (Kyle 2026-11-21): Powerade 2025-26, a full out-of-state bracket with NJ wrestlers in it
const BRACKET_DEFAULT = '930fc38c-966e-43b7-928b-66328ae2513b'
// Memorial section (2026-11-28): the John Goles Tournament 2025-26 and the girls' Ron Mazzola Memorial 2025-26
const DEFAULTS = { mt: '19c3f4d7-8380-4bf3-973c-409ed8169754', ft: '0997cea8-7358-4add-99f9-8f2d92cfb4dc', ms: '309', fs: '22', mw: '11fb1877-6b12-46aa-b29f-d00438963678', fw: '99dc17e8-69d2-412a-bff5-0ae302f9e085', cc: '91', cw: '0ccd2ecb-2e9b-4493-b09a-6c0d8b24e219', ww: 'e23930ca-b241-41a5-84df-5bdc0f4a36b7', tt: '6f65854a-ffa7-4447-94f2-5f295d08a2c7', tw: 'd84e3da2-dbdc-4b7b-89a9-b07033f78a5a', mc: '463cf0f3-33c9-469f-83a2-a99ab6956326', md: '2027-01-02' }   // season-literal-ok: the mock's opening card (Paulsboro Quad) and day
// Season turnover (Kyle 2026-12-02, mock first, boys): the Harry McLaughlin Invitational 2026-27 and Thomas Blewett (on the 2026-27 roster)

export default async function AestheticToolPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams
  const pick = { mt: sp.mt || DEFAULTS.mt, ft: sp.ft || DEFAULTS.ft, ms: sp.ms || DEFAULTS.ms, fs: sp.fs || DEFAULTS.fs, mw: sp.mw || DEFAULTS.mw, fw: sp.fw || DEFAULTS.fw, cc: sp.cc || DEFAULTS.cc, cw: sp.cw || DEFAULTS.cw, ww: sp.ww || DEFAULTS.ww, tt: sp.tt || DEFAULTS.tt, tw: sp.tw || DEFAULTS.tw, mc: sp.mc || DEFAULTS.mc, md: /^\d{4}-\d\d-\d\d$/.test(sp.md ?? '') ? sp.md! : DEFAULTS.md }
  // the mock's About shows the coming season: the newest season's NJSIAA calendar
  const next = (await getSeasons())[0]
  const [{ data }, boysBoard, girlsBoard] = await Promise.all([
    createSupabaseAdmin().from('season_calendar')
      .select('id, season_label, event_date, event_date_end, event_time, event_category, event_type, gender, label, notes')
      .eq('season_id', next.id).order('event_date').order('id'),
    // built fresh here (not the site's cache), so the mock shows changes at once
    buildOffseasonBoard('M'), buildOffseasonBoard('F'),
  ])
  const bt = sp.bt || BRACKET_DEFAULT
  const brackets = await loadTournamentBrackets(createSupabaseAdmin() as never, bt)
  const bracketPicker = (
    <form method="get" className="mb-3 flex flex-wrap items-end gap-3 text-xs text-slate-600">
      <label className="flex flex-col">Tournament id<input name="bt" defaultValue={bt} className="border border-slate-300 px-2 py-1 text-xs w-80" /></label>
      <button className="px-3 py-1 bg-black text-white">Show</button>
      <span className="text-slate-400">The id is in the tournament page&apos;s address (/tournaments/…).</span>
    </form>
  )
  // the world stage (Kyle 2026-11-30, mock first): NJSIAA wrestlers on Team USA
  const worldRows = await worldNjRoster(createSupabaseAdmin())
  const dayCards = await listScheduledCards('M', pick.md)
  const previews = {
    tournament: { M: <TournamentPageCore id={pick.mt} preview={{ memorial: true }} />, F: <TournamentPageCore id={pick.ft} preview={{ memorial: true }} /> },
    offseason: { M: boysBoard, F: girlsBoard },
    school: {
      M: <SchoolProfileCore schoolParam={pick.ms} gender="boys" activeTab="trophy" preview={{ trophyCase: true, localTabs: true, grads: true }} />,
      F: <SchoolProfileCore schoolParam={pick.fs} gender="girls" activeTab="trophy" preview={{ trophyCase: true, localTabs: true, grads: true }} />,
    },
    wrestler: {
      M: <WrestlerProfileCore wrestlerId={pick.mw} preview={{ offseason: true, order: true, fresh: true, career: true, seeHidden: true, world: true, tabs: true }} />,
      F: <WrestlerProfileCore wrestlerId={pick.fw} preview={{ offseason: true, order: true, fresh: true, career: true, seeHidden: true, world: true, tabs: true }} />,
    },
    schoolGrads: {
      M: <SchoolProfileCore schoolParam={pick.ms} gender="boys" activeTab="grads" preview={{ trophyCase: true, localTabs: true, grads: true }} />,
      F: <SchoolProfileCore schoolParam={pick.fs} gender="girls" activeTab="grads" preview={{ trophyCase: true, localTabs: true, grads: true }} />,
    },
    college: {
      // as Insight · Collegiate shows it (Kyle 2026-11-18)
      list: <CollegeListCore live={false} embedded />,
      girlsList: <CollegeListCore live={false} g="F" embedded />,
      page: <CollegePageCore cid={Number(pick.cc) || 91} live={false} />,
      wrestler: <WrestlerProfileCore wrestlerId={pick.cw} preview={{ offseason: true, order: true, fresh: true, career: true, seeHidden: true, world: true, tabs: true }} />,
    },
    // season turnover (2026-12-02, mock first, boys): the school's upcoming schedule, the tournament's teams and returning
    // region qualifiers, the profile's 2026-27 line before the first match
    turnover: {
      school: <SchoolProfileCore schoolParam={pick.ms} gender="boys" activeTab="schedule" preview={{ trophyCase: true, localTabs: true, grads: true, upcoming: true }} />,
      tournament: <TournamentPageCore id={pick.tt} preview={{ memorial: true, entrants: true }} />,
      wrestler: <WrestlerProfileCore wrestlerId={pick.tw} preview={{ offseason: true, order: true, fresh: true, career: true, seeHidden: true, world: true, tabs: true, rosterLine: true }} />,
    },
    // the public match card (2026-12-03, mock first): one card, and the day's cards to click through
    card: {
      page: <MatchCardCore id={pick.mc} pairHref={`?mc={id}&md=${pick.md}&page=card`} />,
      list: (
        <div className="mb-4 text-xs text-slate-600">
          <p className="font-semibold text-slate-800 mb-1">Boys cards on {pick.md} ({dayCards.length}):</p>
          <div className="flex flex-wrap gap-x-3 gap-y-0.5">
            {dayCards.map(c => <a key={c.id} href={`?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([, v]) => v != null) as [string, string][]), mc: c.id, page: 'card' })}`}
              className={`hover:underline ${c.id === pick.mc ? 'font-bold text-black' : ''}`}>{c.label}</a>)}
          </div>
        </div>
      ),
    },
    world: {
      list: <WorldListCore rows={worldRows} embedded live={false} />,
      wrestler: <WrestlerProfileCore wrestlerId={pick.ww} preview={{ offseason: true, order: true, fresh: true, career: true, seeHidden: true, world: true, tabs: true }} />,
    },
  }
  const input = 'border border-slate-300 px-2 py-1 text-xs w-72'
  const picker = (
    <form method="get" className="mb-3 flex flex-wrap items-end gap-3 text-xs text-slate-600">
      <span className="font-semibold text-slate-800">Preview pages:</span>
      <label className="flex flex-col">Boys school id<input name="ms" defaultValue={pick.ms} className={`${input} w-24`} /></label>
      <label className="flex flex-col">Girls school id<input name="fs" defaultValue={pick.fs} className={`${input} w-24`} /></label>
      <label className="flex flex-col">Boys wrestler id<input name="mw" defaultValue={pick.mw} className={input} /></label>
      <label className="flex flex-col">Girls wrestler id<input name="fw" defaultValue={pick.fw} className={input} /></label>
      <label className="flex flex-col">College id<input name="cc" defaultValue={pick.cc} className={`${input} w-20`} /></label>
      <label className="flex flex-col">College wrestler id<input name="cw" defaultValue={pick.cw} className={input} /></label>
      <label className="flex flex-col">World stage wrestler id<input name="ww" defaultValue={pick.ww} className={input} /></label>
      <label className="flex flex-col">Boys tournament id<input name="mt" defaultValue={pick.mt} className={input} /></label>
      <label className="flex flex-col">Girls tournament id<input name="ft" defaultValue={pick.ft} className={input} /></label>
      <label className="flex flex-col">Turnover tournament id (this season)<input name="tt" defaultValue={pick.tt} className={input} /></label>
      <label className="flex flex-col">Turnover wrestler id<input name="tw" defaultValue={pick.tw} className={input} /></label>
      <label className="flex flex-col">Match card id<input name="mc" defaultValue={pick.mc} className={input} /></label>
      <label className="flex flex-col">Match card day<input name="md" type="date" defaultValue={pick.md} className={`${input} w-36`} /></label>
      <button className="px-3 py-1 bg-black text-white">Show</button>
      <span className="text-slate-400">The ids are in each page&apos;s address on the site (/boys/schools/309, /boys/wrestler/…).</span>
    </form>
  )
  return (
    <div className="max-w-6xl mx-auto px-4 pt-4 pb-16">
      <AdminBackButton />
      <h1 className="text-xl font-bold text-slate-900 mt-4 mb-1">Aesthetic Tool</h1>
      <p className="text-sm text-slate-500 mb-6">
        Preview the standard page look: page header and season row, region and district buttons, group
        buttons and tables. Nothing here changes the live site. When a look is approved, copy its settings
        and it gets written into the site theme (src/lib/siteTheme.ts) for every page.
      </p>
      <AestheticClient aboutRows={(data ?? []) as CalendarRow[]} previews={previews} previewPicker={picker} brackets={brackets} bracketPicker={bracketPicker} />
    </div>
  )
}

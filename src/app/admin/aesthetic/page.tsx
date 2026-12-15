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
import { ConferencePageCore } from '@/app/(site)/conferences/_shared/ConferencePageCore'
import { GroupPageCore } from '@/app/(site)/sections/_shared/GroupPageCore'
import { newestEdition } from '@/lib/sevenThingsPublic'
import { MatchCardCore } from '@/app/(site)/meets/_shared/MatchCardCore'
import { DualResultCore } from '@/app/(site)/meets/_shared/DualResultCore'

// the dual result's phone look (Kyle 2026-12-10, mock first, phones only): the real page at phone width in a frame (its
// below-sm styles), the desktop page under it as it is live
function DualPhoneMock({ id }: { id: string }) {
  return (
    <div className="space-y-8">
      <div>
        <p className="mb-2 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">On a phone</p>
        <div className="mx-auto w-[406px] rounded-[2.5rem] border-8 border-slate-900 bg-slate-900 shadow-xl">
          <iframe src={`/mock-frame/dual-result?id=${encodeURIComponent(id)}`} title="Dual result on a phone" className="block h-[844px] w-[390px] rounded-[2rem] bg-white" />
        </div>
      </div>
      <div>
        <p className="mb-2 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">On a computer (unchanged)</p>
        <DualResultCore id={id} />
      </div>
    </div>
  )
}
import { schoolBanner } from '@/lib/schoolBanner'
import { easternDate } from '@/lib/challenge'

export const dynamic = 'force-dynamic'

// The new pages in the mock (Kyle 2026-11-13) open on these until another is picked: Paulsboro and DePaul Catholic
// (Trophy Case); Cameron Sontz and Elle Changaris (on the Off-Season board)
// College (Kyle 2026-11-17, mock first): Rutgers (91) and Anthony Ashnault
// Career board (Kyle 2026-11-29, mock first): graduates get career totals, every profile a district/region/state medal row
// Brackets (Kyle 2026-11-21): Powerade 2025-26, a full out-of-state bracket with NJ wrestlers in it
const BRACKET_DEFAULT = '930fc38c-966e-43b7-928b-66328ae2513b'
// Memorial section (2026-11-28): the John Goles Tournament 2025-26 and the girls' Ron Mazzola Memorial 2025-26
const DEFAULTS = { mt: '19c3f4d7-8380-4bf3-973c-409ed8169754', ft: '0997cea8-7358-4add-99f9-8f2d92cfb4dc', ms: '309', fs: '188', mw: '11fb1877-6b12-46aa-b29f-d00438963678', fw: '99dc17e8-69d2-412a-bff5-0ae302f9e085', cc: '91', cw: '0ccd2ecb-2e9b-4493-b09a-6c0d8b24e219', ww: 'e23930ca-b241-41a5-84df-5bdc0f4a36b7', tt: '6f65854a-ffa7-4447-94f2-5f295d08a2c7', tw: 'd84e3da2-dbdc-4b7b-89a9-b07033f78a5a', mc: '463cf0f3-33c9-469f-83a2-a99ab6956326', md: '2027-01-02' }   // season-literal-ok: the mock's opening card (Paulsboro Quad) and day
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
  // Conference and group pages (Kyle 2026-12-04, mock first): school-style header, Standings / Leaderboards (/ History)
  const cf = /^[a-z-]+$/.test(sp.cf ?? '') ? sp.cf! : 'big-north-conference'
  const [secSlug, grpSlug] = /^[a-z-]+\/[a-z0-9-]+$/.test(sp.sg ?? '') ? sp.sg!.split('/') : ['north-i', 'group-3']
  const orgPage = (side: 'boys' | 'girls', kind: 'conference' | 'group') => {
    const raw = { ...sp, gender: side }
    return kind === 'conference'
      ? <ConferencePageCore slug={cf} raw={raw} path="/admin/aesthetic" keep={{ page: 'conference', cf }} />
      : <GroupPageCore secSlug={secSlug} grpSlug={grpSlug} raw={raw} path="/admin/aesthetic" keep={{ page: 'group', sg: `${secSlug}/${grpSlug}` }} />
  }
  const [sevenM, sevenF] = await Promise.all([newestEdition('M'), newestEdition('F')])
  // the rankings hover on a match card (Kyle 2026-12-10, mock first): each side's next scheduled dual
  const nextDual = async (side: 'boys' | 'girls') => {
    const { data } = await createSupabaseAdmin().from(`${side}_schedule_events`).select('id').eq('status', 'pushed').eq('kind', 'dual')
      .gte('date_start', easternDate()).order('date_start').limit(1)
    return (data?.[0]?.id as string | undefined) ?? null
  }
  const [cardM, cardF] = await Promise.all([nextDual('boys'), nextDual('girls')])
  // the finished dual's flatter header (Kyle 2026-12-10, mock first): each side's newest wrestled dual (boys: ?dr=<id>)
  const lastDual = async (t: 'dual_meets' | 'dual_meets_girls') => {
    const { data } = await createSupabaseAdmin().from(t).select('id').not('team1_score', 'is', null).lte('meet_date', easternDate()).order('meet_date', { ascending: false }).limit(1)
    return (data?.[0]?.id as string | undefined) ?? null
  }
  const [dualM, dualF] = await Promise.all([sp.dr ? Promise.resolve(sp.dr) : lastDual('dual_meets'), lastDual('dual_meets_girls')])
  // the sponsor thank-you bar's two sample schools per side: the school picked above and Cedar Grove (60), with their
  // header colors and logo as the school page draws them
  const thanksOf = async (g: 'M' | 'F', ids: number[]) => {
    const { data: rows } = await createSupabaseAdmin().from('schools').select('id, display_name, primary_color, secondary_color, color_tertiary, header_background, logo_url').in('id', ids.filter(n => Number.isInteger(n)))
    return ids.flatMap(id => { const r = (rows ?? []).find(x => x.id === id); if (!r) return []; const c = schoolBanner(r.header_background, r.primary_color, r.secondary_color, r.color_tertiary); return [{ name: r.display_name as string, program: `${g === 'F' ? 'Girls' : 'Boys'} Wrestling`, bg: c.bg, text: c.text, logo: (r.logo_url as string | null) ?? null }] })
  }
  const sponsorThanks = { M: await thanksOf('M', [Number(pick.ms), 60]), F: await thanksOf('F', [Number(pick.fs), 60]) }
  const previews = {
    sponsorThanks,
    sevenThings: { M: sevenM, F: sevenF },
    dualResult: {
      M: dualM ? <DualPhoneMock id={dualM} /> : null,
      F: dualF ? <DualPhoneMock id={dualF} /> : null,
    },
    matchCard: {
      M: cardM ? <MatchCardCore id={cardM} preview={{ rankHover: true }} /> : null,
      F: cardF ? <MatchCardCore id={cardF} preview={{ rankHover: true }} /> : null,
    },
    conference: { M: orgPage('boys', 'conference'), F: orgPage('girls', 'conference') },
    group: { M: orgPage('boys', 'group'), F: orgPage('girls', 'group') },
    tournament: { M: <TournamentPageCore id={pick.mt} preview={{ memorial: true, entrants: true, qualifiersTop: true }} />, F: <TournamentPageCore id={pick.ft} preview={{ memorial: true, entrants: true, qualifiersTop: true }} /> },
    offseason: { M: boysBoard, F: girlsBoard },
    school: {
      M: <>{/* the school header on a phone (Kyle 2026-12-10: Follow anchored right, no "Your school") */}
        <div className="py-6"><p className="mb-2 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">On a phone</p>
          <div className="mx-auto w-[406px] rounded-[2.5rem] border-8 border-slate-900 bg-slate-900 shadow-xl"><iframe src={`/mock-frame/school?id=${encodeURIComponent(String(pick.ms))}&g=boys&ran=1`} title="School page on a phone" className="block h-[844px] w-[390px] rounded-[2rem] bg-white" /></div>
          <p className="mb-2 mt-8 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">On a computer</p></div>
        <SchoolProfileCore schoolParam={pick.ms} gender="boys" activeTab="ranked" preview={{ mergedNote: true, trophyCase: true, localTabs: true, grads: true, follow: true, ranked: true, allTimeLineup: true, followRight: true, schoolRan: true }} /></>,
      F: <>{/* the school header on a phone (Kyle 2026-12-10: Follow anchored right, no "Your school") */}
        <div className="py-6"><p className="mb-2 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">On a phone</p>
          <div className="mx-auto w-[406px] rounded-[2.5rem] border-8 border-slate-900 bg-slate-900 shadow-xl"><iframe src={`/mock-frame/school?id=${encodeURIComponent(String(pick.fs))}&g=girls&ran=1`} title="School page on a phone" className="block h-[844px] w-[390px] rounded-[2rem] bg-white" /></div>
          <p className="mb-2 mt-8 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">On a computer</p></div>
        <SchoolProfileCore schoolParam={pick.fs} gender="girls" activeTab="ranked" preview={{ mergedNote: true, trophyCase: true, localTabs: true, grads: true, follow: true, ranked: true, allTimeLineup: true, followRight: true, schoolRan: true }} /></>,
    },
    wrestler: {
      M: <WrestlerProfileCore wrestlerId={pick.mw} preview={{ offseason: true, order: true, fresh: true, career: true, seeHidden: true, world: true, tabs: true, follow: true }} />,
      F: <WrestlerProfileCore wrestlerId={pick.fw} preview={{ offseason: true, order: true, fresh: true, career: true, seeHidden: true, world: true, tabs: true, follow: true }} />,
    },
    college: {
      // as Insight · Collegiate shows it (Kyle 2026-11-18)
      list: <CollegeListCore live={false} embedded />,
      girlsList: <CollegeListCore live={false} g="F" embedded />,
      page: <CollegePageCore cid={Number(pick.cc) || 91} live={false} />,
      wrestler: <WrestlerProfileCore wrestlerId={pick.cw} preview={{ offseason: true, order: true, fresh: true, career: true, seeHidden: true, world: true, tabs: true }} />,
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

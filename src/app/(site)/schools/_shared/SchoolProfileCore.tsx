import { addGrades } from '@/lib/gradeNames'
import { supabase } from '@/lib/supabase/public-cached'
import { loadSchoolGrads } from '@/lib/schoolGrads'
import { schoolSponsors } from '@/lib/sponsors'
import { SPONSORS_LIVE } from '@/lib/sponsorPages'
import { getSeasonLabel, getSeasons } from '@/lib/seasons-server'
import { workingSeason, liveSeasonId } from '@/lib/seasons'
import Link from 'next/link'
import { loadTrophyCase } from '@/lib/trophyCase'
import { loadSchoolUpcoming } from '@/lib/schoolUpcoming'
import { powerRankBox, conferenceRankBox } from '@/lib/schoolRankBoxes'
import { teamRanks, publishedWeeks } from '@/lib/publicRankings'
import { notFound } from 'next/navigation'
import { getActiveSeason } from '@/lib/get-season'
import { getSchoolSeasonName } from '@/lib/schoolSeasonNames'
import { isPlaceholderName } from '@/lib/personName'
import { conferenceToSlug } from '@/lib/conferences'
import { sectionToSlug, groupToSlug } from '@/lib/sections'
import { SchoolTabs } from '../[school]/SchoolTabs'
import { schoolNews } from '@/lib/sevenThingsNews'
import { SchoolHeader } from '@/components/SchoolHeader'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { programOverrides } from '@/lib/schoolProgramProfile'
import { seasonRosters } from '@/lib/rolledRoster'
import { countedSchoolless } from '@/lib/schoolless'
import { schoolAlignment } from '@/lib/schoolAlignment'
import { streamingLinkFor, shownStreams } from '@/lib/streamingLinks'
import { njWeight } from '@/lib/njWeight'
import { homeSchools, homeSchoolGirls } from '@/lib/homeSchools'

// ── Types ──────────────────────────────────────────────────────────────────────

type CoopMembership = {
  coop_school_id: number
  coop_name: string
  season: number
  gender: string
  is_primary: boolean
}

type CoopMember = {
  member_school_id: number
  member_name: string
  is_primary: boolean
  season: number
  gender: string
}

type SchoolProfile = {
  id: number
  display_name: string
  short_name: string | null
  mascot: string | null
  nickname: string | null
  primary_color: string | null
  secondary_color: string | null
  tertiary_color: string | null
  color_primary: string | null
  color_secondary: string | null
  color_tertiary: string | null
  header_background: string | null
  town: string | null
  county: string | null
  section: string | null
  classification: string | null
  founded_year: number | null
  website_url: string | null
  address: string | null
  twitter_handle: string | null
  athletic_conference: string | null
  logo_url: string | null
}

type BreakdownRow = {
  tournament_type: string
  total_points: number
  win_count: number
}

type WrestlerRow = {
  wrestler_id: string
  wrestler_name: string
  primary_weight: number
  districts_placement: string | null
  districts_short: string | null
  regions_placement: string | null
  regions_short: string | null
  state_placement: string | null
  home?: { name: string; logo: string | null } | null
  listedOnly?: boolean   // on the school's own roster, no results yet: a name, no link
}

type LeaderRow = {
  wrestler_id: string
  wrestler_name: string
  primary_weight: number
  win_count: number
  fall_count: number
  fastest_fall_sec: number | null
  bonus_pct: number
  district_points: number
  region_points: number
  state_points: number
  total_points: number
}

// ── Helpers ────────────────────────────────────────────────────────────────────

const TOURNEY_LABEL_M: Record<string, string> = { districts: 'Districts', regions: 'Regions', boys_state: 'State' }
const TOURNEY_LABEL_F: Record<string, string> = { districts: 'Districts', girls_regions: 'Regions', girls_state: 'State' }

// ── Core page component ────────────────────────────────────────────────────────

export async function SchoolProfileCore({
  schoolParam,
  gender,
  activeTab,
  preview,
}: {
  schoolParam: string
  gender: 'boys' | 'girls'
  activeTab: string
  // the Trophy Case tab (Kyle 2026-11-13; live 2026-11-14: the site routes pass it); tabs that switch in place (the Aesthetic Tool)
  preview?: { sponsors?: boolean; trophyCase?: boolean; localTabs?: boolean; grads?: boolean; upcoming?: boolean; teamRank?: boolean; follow?: boolean; ranked?: boolean; allTimeLineup?: boolean; followRight?: boolean; frame?: boolean; mergedNote?: boolean; schoolRan?: boolean }
}) {
  const schoolId = parseInt(schoolParam, 10)
  if (!schoolId) notFound()

  const genderCode: 'M' | 'F' = gender === 'girls' ? 'F' : 'M'

  const season = await getActiveSeason(genderCode)

  const { data: profileData, error: profileError } = await supabase
    .from('schools')
    .select('id, display_name, short_name, mascot, nickname, primary_color, secondary_color, tertiary_color, color_primary, color_secondary, color_tertiary, header_background, town, county, section, classification, founded_year, website_url, twitter_handle, athletic_conference, logo_url, is_nj, address')
    .eq('id', schoolId)
    .maybeSingle()

  if (profileError) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-20 text-center">
        <h1 className="text-xl font-bold text-red-600 mb-2">Error loading school profile</h1>
        <p className="text-sm text-slate-600">schools query failed: {profileError.message}</p>
      </div>
    )
  }

  if (!profileData) notFound()
  if (!(profileData as any).is_nj) notFound()

  // this gender's own mascot, nickname, founded year and links, set by its coach (2026-12-11; blank = the school's)
  let profile = { ...(profileData as SchoolProfile), ...(await programOverrides(schoolId, genderCode)) } as SchoolProfile

  const pc = profile.primary_color ?? '#1a1a2e'

  // ── Co-op data + gender-specific display name ──────────────────────────────
  const genderSchoolTable = gender === 'girls' ? 'girls_schools' : 'boys_schools'
  const [{ data: coopMemberships }, { data: coopMemberData }, { data: genderSchoolData }, seasonName] = await Promise.all([
    supabase.rpc('get_coop_membership', { p_school_id: schoolId }),
    supabase.rpc('get_coop_members', { p_coop_school_id: schoolId }),
    supabase.from(genderSchoolTable).select('display_name').eq('school_id', schoolId).maybeSingle(),
    getSchoolSeasonName(supabase, schoolId, season, genderCode),
  ])

  // The name for this season wins; otherwise the gender-specific name.
  const shownName = seasonName ?? genderSchoolData?.display_name
  if (shownName) {
    profile = { ...profile, display_name: shownName }
  }

  const memberships = (coopMemberships ?? []) as CoopMembership[]
  const coopMembers = ((coopMemberData ?? []) as CoopMember[]).filter(
    m => m.season === season && (m.gender === genderCode || m.gender === 'B')
  )

  const TOURNEY_LABEL = gender === 'girls' ? TOURNEY_LABEL_F : TOURNEY_LABEL_M

  const activeCoop = memberships.find(
    r => r.season === season && (r.gender === genderCode || r.gender === 'B')
  )

  const dataSchoolId = activeCoop ? activeCoop.coop_school_id : schoolId

  const seasonLabel = (await getSeasonLabel(season)) ?? ''
  const coopGenderLabel =
    activeCoop?.gender === 'M' ? 'Boys' :
    activeCoop?.gender === 'F' ? 'Girls' : 'Boys & Girls'

  let rows: WrestlerRow[] = []
  let bdRows: BreakdownRow[] = []
  let leaderRows: LeaderRow[] = []
  let teamScoreRows: { tournament_type: string; total_points: number }[] = []

  try {
    const wrestlersPromise = supabase.rpc('school_wrestlers', { p_school_id: dataSchoolId, p_gender: genderCode, p_season: season })

    const tsPromise = supabase.from('precomputed_team_scores')
      .select('tournament_type, total_points')
      .eq('school_id', dataSchoolId).eq('season_id', season)

    const [bdResult, wrResult, ldResult, tsResult] = await Promise.all([
      supabase.rpc('school_points_breakdown', { p_school_id: dataSchoolId, p_gender: genderCode, p_season: season }),
      wrestlersPromise,
      supabase.rpc('school_leaderboard', { p_school_id: dataSchoolId, p_gender: genderCode, p_season: season }),
      tsPromise,
    ])

    rows = (wrResult.data ?? []) as WrestlerRow[]
    bdRows = (bdResult.data ?? []) as BreakdownRow[]
    leaderRows = (ldResult.data ?? []) as LeaderRow[]
    teamScoreRows = (tsResult.data ?? []) as { tournament_type: string; total_points: number }[]

    if (teamScoreRows.length === 0 && !activeCoop) {
      const altNames = [profile.display_name, schoolParam]
      for (const altName of new Set(altNames)) {
        const { data: tsRetry } = await supabase
          .from('precomputed_team_scores')
          .select('tournament_type, total_points')
          .eq('school_name', altName)
          .eq('season_id', season)
        if (tsRetry && tsRetry.length > 0) {
          teamScoreRows = tsRetry as { tournament_type: string; total_points: number }[]
          break
        }
      }
    }
  } catch (e) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-20 text-center">
        <h1 className="text-xl font-bold text-red-600 mb-2">Error loading wrestling data</h1>
        <p className="text-sm text-slate-600">{e instanceof Error ? e.message : 'Unknown error'}</p>
      </div>
    )
  }

  const boysTypes = ['boys_districts', 'regions', 'boys_state']
  const girlsTypes = ['girls_districts', 'girls_regions', 'girls_state']
  const relevantTypes = gender === 'girls' ? girlsTypes : boysTypes

  const tsMap = new Map<string, number>()
  for (const r of teamScoreRows) {
    if (relevantTypes.includes(r.tournament_type)) {
      tsMap.set(r.tournament_type, (tsMap.get(r.tournament_type) ?? 0) + Number(r.total_points))
    }
  }

  const districtKey = gender === 'girls' ? 'girls_districts' : 'boys_districts'
  const regionKey = gender === 'girls' ? 'girls_regions' : 'regions'
  const stateKey = gender === 'girls' ? 'girls_state' : 'boys_state'

  const teamScore = tsMap.size > 0 ? {
    district_points: tsMap.get(districtKey) ?? 0,
    region_points: tsMap.get(regionKey) ?? 0,
    state_points: tsMap.get(stateKey) ?? 0,
    total_points: [...tsMap.values()].reduce((a, b) => a + b, 0),
  } : null

  const totalPts = teamScore?.total_points ?? bdRows.reduce((sum, r) => sum + Number(r.total_points), 0)
  const totalWins = bdRows.reduce((sum, r) => sum + Number(r.win_count), 0)

  let districtLabel: string | null = null
  let regionLabel: string | null = null
  let headCoachName: string | null = null

  if (profile.id > 0) {
    // district / region / conference from the side's tables (src/lib/schoolAlignment.ts)
    const [align, coachData] = await Promise.all([
      schoolAlignment(genderCode, profile.id, season),
      // Coaches are kept per gender (the old shared coaches table is retired).
      // A coach stays on the page until a newer season has one: the page's
      // season if it has a head coach, else the latest earlier one, else the
      // newest on file (coaches collected ahead of a season that isn't live yet).
      supabase.from(genderCode === 'F' ? 'girls_coaches' : 'boys_coaches').select('name, season_id').eq('school_id', dataSchoolId).eq('title', 'Head Coach').eq('is_active', true).order('season_id', { ascending: false }),
    ])
    districtLabel = align.district
    regionLabel = align.region
    if (align.conference) profile = { ...profile, athletic_conference: align.conference }
    if (!coachData.error && coachData.data?.length) {
      const coaches = coachData.data as { name: string; season_id: number | null }[]
      const pick = coaches.find(c => c.season_id === season)
        ?? coaches.find(c => c.season_id != null && c.season_id < season)
        ?? coaches[0]
      headCoachName = pick?.name ?? null
    }
  }

  const tags: string[] = []
  if (profile.town) tags.push(profile.town)
  if (profile.county) tags.push(`${profile.county} County`)
  const districtNum = districtLabel?.match(/\d+/)?.[0] ?? null
  const regionNum = regionLabel?.match(/\d+/)?.[0] ?? null
  const genderBase = gender === 'girls' ? '/girls' : '/boys'
  const conferenceSlug = profile.athletic_conference ? conferenceToSlug(profile.athletic_conference) : null
  const secSlug = profile.section ? sectionToSlug(profile.section) : null
  const grpSlug = profile.classification ? groupToSlug(profile.classification) : null
  const classLabel = profile.section && profile.classification
    ? (profile.section === 'Non-Public' ? `Non-Public ${profile.classification}` : `${profile.section} Group ${profile.classification}`)
    : null

  // the Power Rankings and Conference Rankings boxes (Kyle 2026-11-16)
  // the team rankings (Kyle 2026-12-06, approved): State rank in front of the name, section rank in the stat table (boys)
  // girls too (Kyle 2026-12-07: "girls weren't getting the tools as we built them for the boys"): the boxes show once that
  // side has a published ranking week, so a side with no rankings yet shows nothing new
  // this season's ranks: on this season's page or the side's default page, never an older past season (code review 2026-12-07)
  // Loads that depend on nothing below start here and run alongside the rest of the page (2026-12-17: the page read
  // some thirty things one after another, 2 to 4 seconds uncached). Each is awaited where it is used, as before.
  const go = <T,>(p: PromiseLike<T>): Promise<T> => { const q = Promise.resolve(p); q.catch(() => {}); return q }
  const gM = genderCode === 'F' ? 'F' : 'M'
  const early = {
    streams: go(streamingLinkFor(createSupabaseAdmin(), genderCode, dataSchoolId, season)),
    enrollment: go(createSupabaseAdmin().from('school_classifications').select('season_id, enrollment').eq('school_id', schoolId).eq('gender', genderCode).not('enrollment', 'is', null).order('season_id', { ascending: false }).limit(5)),
    otherSide: go(createSupabaseAdmin().from(gender === 'girls' ? 'boys_schools' : 'girls_schools').select('school_id').eq('school_id', schoolId).maybeSingle()),
    ranBy: go(createSupabaseAdmin().from('school_access').select('user_id', { count: 'exact', head: true }).eq('school_id', schoolId).eq('program', genderCode)),
    trophy: preview?.trophyCase ? go(loadTrophyCase(schoolId, genderCode)) : null,
    grads: preview?.grads ? go(loadSchoolGrads(schoolId, gM, !!preview?.localTabs)) : null,
    sponsors: SPONSORS_LIVE || preview?.sponsors ? go(schoolSponsors(createSupabaseAdmin(), schoolId, gM)) : null,
    news: go(schoolNews(gM, schoolId, dataSchoolId).catch(() => [])),
    homes: go(Promise.all([homeSchools(genderCode, season), homeSchoolGirls(genderCode, season)])),
  }
  const seasonsAll = await getSeasons()
  const rankSeason = season === workingSeason(seasonsAll, genderCode)?.id || season === liveSeasonId(seasonsAll, genderCode)
  const rankOn = rankSeason && (preview?.teamRank || genderCode === 'M' || (await publishedWeeks(genderCode)).length > 0)
  const myRank = rankOn ? (await teamRanks(genderCode))[dataSchoolId] ?? null : null
  const rankHref = `/${gender}/insight/rankings`
  const sectionBox = rankOn ? (myRank?.section ? { place: myRank.section.rank, of: myRank.section.of, label: myRank.section.name, href: rankHref } : null) : undefined
  // State and Group ranks beside it (Kyle 2026-12-06: "show state/group/section ranks as well")
  const stateBox = rankOn ? (myRank?.state ? { place: myRank.state, of: 25, label: 'State', href: rankHref } : null) : undefined
  const groupBox = rankOn ? (myRank?.group ? { place: myRank.group.rank, of: myRank.group.of, label: myRank.group.name, href: rankHref } : null) : undefined
  const [powerBox, confBox] = await Promise.all([
    powerRankBox(genderCode, season, dataSchoolId, profile.section, profile.classification, secSlug && grpSlug ? `/sections/${secSlug}/${grpSlug}?gender=${gender}` : null),
    conferenceRankBox(genderCode, season, dataSchoolId),
  ])

  rows.sort((a, b) => a.primary_weight - b.primary_weight)

  // The season roster: the postseason list (school_wrestlers) plus everyone who wrestled for the
  // school that season in duals or in-season tournaments, at her most common weight. The Roster
  // tab and season leaders use it; the postseason numbers keep `rows`.
  // each wrestler's name with their grade that season ("Name, Sr"; Kyle 2026-12-09) — after seasonRoster, which matches on ids
  const [homeOf, homeGirls] = await early.homes
  // a team whose school gave us its roster (the teams of several schools; Kyle 2026-12-15: "since the school provided, we
  // should add everyone and just not list weights if we don't know them … nothing to click"): everyone on it is listed
  const schoolGave = homeOf.size > 0 && await teamHasHomeSchools(dataSchoolId, season, genderCode, homeGirls)
  let rosterRows = await seasonRoster(dataSchoolId, genderCode, season, seasonLabel, rows)
  if (schoolGave) {
    const have = new Set(rosterRows.map(w => w.wrestler_id))
    const { data: all } = await createSupabaseAdmin().from('girls_season_rosters').select('wrestler_id, name, weight').eq('season_id', season).eq('school_id', dataSchoolId).eq('status', 'confirmed').not('wrestler_id', 'is', null).limit(500)
    rosterRows = [...rosterRows, ...(all ?? []).filter(r => !have.has(r.wrestler_id as string)).map(r => ({
      wrestler_id: r.wrestler_id as string, wrestler_name: r.name as string, primary_weight: (r.weight as number | null) ?? 0,
      districts_placement: null, districts_short: null, regions_placement: null, regions_short: null, state_placement: null, listedOnly: true,
    }))]
  }
  let roster = await addGrades(rosterRows, season)
  leaderRows = await addGrades(leaderRows, season)

  // A team of several schools whose girls each represent their own school (Kyle 2026-12-15, Greater Egg Harbor Regional;
  // src/lib/homeSchools.ts). The team's page tags each girl with her school. A member school's page mirrors the team
  // (schedule, results, team numbers) and lists only its own girls on the roster and leaders.
  const partOfTeam = !!activeCoop && homeOf.size > 0 && (homeGirls.has(schoolId) || await teamHasHomeSchools(dataSchoolId, season, genderCode, homeGirls))
  if (partOfTeam) {
    const own = homeGirls.get(schoolId) ?? new Set<string>()
    rows = rows.filter(w => own.has(w.wrestler_id))
    roster = roster.filter(w => own.has(w.wrestler_id))
    leaderRows = leaderRows.filter(w => own.has(w.wrestler_id))
  } else if (homeOf.size) {
    roster = roster.map(w => { const h = homeOf.get(w.wrestler_id); return h ? { ...w, home: { name: h.name, logo: h.logo } } : w })
  }

  const medalPlaces = new Set(['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'])
  const stateMedalists = rows.filter(w => w.state_placement && medalPlaces.has(w.state_placement)).length

  const basePath = `${genderBase}/schools/${schoolParam}`

  // the program's streaming page (Kyle 2026-11-18): admin-only table, read on the server; carried forward from the newest
  // season on file
  // Hudl and / or NFHS Network (Kyle 2026-11-19): both until the microcheck picks the home account
  const streams = shownStreams(await early.streams).map(s => ({ label: s.label, url: s.url }))

  // enrollment (Kyle 2026-12-04): this season's NJSIAA classification, else the newest on file (school_classifications)
  let enrollment: number | null = null
  {
    const { data: ec } = await early.enrollment
    const rows = (ec ?? []) as { season_id: number; enrollment: number }[]
    enrollment = (rows.find(r => r.season_id === season) ?? rows.find(r => r.season_id < season) ?? rows[rows.length - 1])?.enrollment ?? null
  }

  // merged into another school this season on this side (Kyle 2026-12-13, "a merge is a merge"; live the same day): a line
  // pointing to the program that carries it
  let mergedInto: { id: number; name: string } | null = null
  if (preview?.mergedNote) {
    const adm = createSupabaseAdmin()
    const { data: m } = await adm.from('inactive_school_seasons').select('merged_into_school_id').eq('school_id', schoolId).eq('season_id', season).eq('gender', genderCode).not('merged_into_school_id', 'is', null).maybeSingle()
    const to = m?.merged_into_school_id as number | undefined
    if (to) {
      const [{ data: sn }, { data: own }] = await Promise.all([
        adm.from('school_season_names').select('display_name').eq('school_id', to).eq('season_id', season).eq('gender', genderCode).maybeSingle(),
        adm.from('schools').select('display_name').eq('id', to).maybeSingle(),
      ])
      mergedInto = { id: to, name: (sn?.display_name as string | undefined) ?? (own?.display_name as string | undefined) ?? '' }
    }
  }

  // the "View Boys / Girls Program" box only when the school is on the other side's list (Kyle 2026-12-15: Greater Egg
  // Harbor Regional is a girls team only)
  const { data: otherSide, error: otherErr } = await early.otherSide
  const otherHasProgram = !!otherSide || !!otherErr   // a failed read keeps the box, as before

  // School Ran (Kyle 2026-12-15, live): this program has at least one school access account, so the school runs its page
  const { count: ranBy } = await early.ranBy
  const schoolRan = !!preview?.schoolRan || (ranBy ?? 0) > 0

  return (
    <>
      <SchoolHeader
        followRight={!!preview?.followRight}
        schoolRan={schoolRan}
        otherGenderHasProgram={otherHasProgram}
        otherProgramHref={preview?.frame ? `/mock-frame/school?id=${encodeURIComponent(schoolParam)}&g=${gender === 'boys' ? 'girls' : 'boys'}` : undefined}
        schoolId={profile.id}
        schoolParam={schoolParam}
        schoolName={profile.display_name}
        mascot={profile.mascot}
        nickname={profile.nickname}
        colorPrimary={profile.color_primary}
        colorSecondary={profile.color_secondary}
        colorTertiary={profile.color_tertiary}
        headerBackground={profile.header_background}
        logoUrl={profile.logo_url}
        gender={gender}
        activeTab={activeTab}
        activeSeason={season}
        tags={tags}
        districtLabel={districtLabel}
        districtNum={districtNum}
        regionLabel={regionLabel}
        regionNum={regionNum}
        classLabel={classLabel}
        secSlug={secSlug}
        grpSlug={grpSlug}
        conferenceSlug={conferenceSlug}
        athleticConference={profile.athletic_conference}
        websiteUrl={profile.website_url}
        twitterHandle={profile.twitter_handle}
        streams={streams}
        stateRank={myRank?.state ?? null}
        headCoach={headCoachName}
        address={profile.address}
        enrollment={enrollment}
      />

      <div className="max-w-7xl mx-auto px-4 py-6">{/* wider on a desktop (Kyle 2026-12-06: tables scrolled sideways next to blank space) */}
        <Link
          href={`${genderBase}/schools`}
          className="inline-flex items-center text-sm text-slate-500 hover:text-slate-800 mb-6 transition-colors"
        >
          ← School Directory
        </Link>

        {activeCoop && partOfTeam && (
          <div className="mb-6 border border-black bg-white rounded-none px-4 py-3 flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-slate-900">
                {seasonLabel} {coopGenderLabel}: Wrestles as part of{' '}
                <Link href={`${genderBase}/schools/${activeCoop.coop_school_id}`} className="underline">
                  {activeCoop.coop_name}
                </Link>
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                The schedule, results and team numbers are the team&apos;s. The roster and leaders are {profile.display_name}&apos;s own wrestlers.
              </p>
            </div>
            <Link
              href={`${genderBase}/schools/${activeCoop.coop_school_id}`}
              className="shrink-0 text-xs font-medium text-slate-900 border border-black bg-white px-3 py-1.5 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              Team page →
            </Link>
          </div>
        )}

        {activeCoop && !partOfTeam && (
          <div className="mb-6 border border-amber-300 bg-amber-50 rounded-none px-4 py-3 flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-amber-900">
                {seasonLabel} {coopGenderLabel}: Competed as{' '}
                <Link href={`${genderBase}/schools/${activeCoop.coop_school_id}`} className="underline hover:text-amber-700">
                  {activeCoop.coop_name}
                </Link>
              </p>
              <p className="text-xs text-amber-700 mt-0.5">
                Results below reflect the combined co-op program.
              </p>
            </div>
            <Link
              href={`${genderBase}/schools/${activeCoop.coop_school_id}`}
              className="shrink-0 text-xs font-medium text-amber-800 border border-amber-300 bg-white px-3 py-1.5 hover:bg-amber-100 transition-colors whitespace-nowrap"
            >
              Co-op page →
            </Link>
          </div>
        )}

        {coopMembers.length > 0 && (
          <div className="mb-6 border border-black rounded-none bg-white overflow-hidden">
            <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Co-op Program</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-200 text-slate-500">
                {seasonLabel}
              </span>
            </div>
            <div className="divide-y divide-slate-100">
              {coopMembers.map(m => (
                <Link
                  key={m.member_school_id}
                  href={`${genderBase}/schools/${m.member_school_id}`}
                  className="flex items-center justify-between px-4 py-2.5 hover:bg-slate-50 transition-colors group"
                >
                  <span className="text-sm font-medium text-slate-800 group-hover:underline">{m.member_name}</span>
                  <div className="flex items-center gap-2">
                    {m.is_primary && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-blue-50 text-blue-600 font-medium">Primary</span>
                    )}
                    <svg className="w-3.5 h-3.5 text-slate-300 group-hover:text-slate-500 transition-colors" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                    </svg>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}

        {mergedInto && !partOfTeam && (
          <Link href={`/${gender}/schools/${mergedInto.id}`} className="mb-4 flex flex-wrap items-center justify-between gap-2 border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-slate-800 hover:bg-amber-100">
            <span>In {season - 1}-{String(season).slice(2)}, {profile.display_name} {gender} wrestle as <b>{mergedInto.name}</b>. This season&apos;s results are on that page.</span>
            <span className="shrink-0 font-semibold underline">Go to {mergedInto.name} →</span>
          </Link>
        )}
        <SchoolTabs
          school={schoolParam}
          gender={gender}
          activeTab={activeTab}
          primaryColor={pc}
          basePath={basePath}
          schoolData={{
            display_name: profile.display_name,
            primary_color: profile.primary_color,
            secondary_color: profile.secondary_color,
            logo_url: profile.logo_url,
          }}
          wrestlers={rows}
          roster={roster}
          dataSchoolId={partOfTeam ? dataSchoolId : undefined}
          breakdown={bdRows}
          leaders={leaderRows}
          teamScore={teamScore}
          totalPts={totalPts}
          totalWins={totalWins}
          stateMedalists={stateMedalists}
          tourneyLabel={TOURNEY_LABEL}
          activeSeason={season}
          trophy={early.trophy ? await early.trophy : null}
          grads={early.grads ? await early.grads : null}
          rankBoxes={{ power: powerBox, conference: confBox, section: sectionBox, state: stateBox, ...(genderCode === 'F' ? {} : { group: groupBox }) /* girls have no groups (Kyle 2026-12-07) */ }}
          localTabs={preview?.localTabs}
          // the Sponsors tab (Kyle 2026-12-15): every sponsor the school entered. With the banners: off the public site until
          // SPONSORS_LIVE; the Aesthetic Tool shows it (made-up sponsors when the school has none)
          sponsors={early.sponsors ? await early.sponsors : null} sponsorsSample={!!preview?.sponsors}
          upcoming={preview?.upcoming ? await loadSchoolUpcoming(partOfTeam ? dataSchoolId : schoolId, genderCode, season) : null}
          // this season's rankings only, read for the co-op the page belongs to (code review 2026-12-07)
          rankedTab={!!preview?.ranked && rankSeason} rankedSchoolId={dataSchoolId} allTimeTab={!!preview?.allTimeLineup}
          // the News tab after Schedule (Kyle 2026-12-09; shipped the same day)
          news={await early.news}
        />
      </div>
    </>
  )
}

/** the team this school is part of has girls who represent its member schools (a member with no girls of its own yet
 *  still counts) */
async function teamHasHomeSchools(teamId: number, season: number, g: 'M' | 'F', homeGirls: Map<number, Set<string>>): Promise<boolean> {
  const { data } = await createSupabaseAdmin().from('school_coops').select('member_school_id').eq('coop_school_id', teamId).eq('season', season).in('gender', [g, 'B'])
  return (data ?? []).some(r => homeGirls.has(r.member_school_id as number))
}

async function seasonRoster(schoolId: number, g: 'M' | 'F', season: number, seasonLabel: string, postseason: WrestlerRow[]): Promise<WrestlerRow[]> {
  const meetTable = g === 'F' ? 'dual_meets_girls' : 'dual_meets'
  const boutTable = g === 'F' ? 'dual_meet_matches_girls' : 'dual_meet_matches'
  const tTable    = g === 'F' ? 'in_season_tournaments_girls' : 'in_season_tournaments'
  const tbTable   = g === 'F' ? 'tournament_bouts_girls' : 'tournament_bouts'
  const weights = new Map<string, Map<number, number>>()
  const add = (id: string | null, wt: number | null) => {
    if (!id || wt == null) return
    const m = weights.get(id) ?? new Map<number, number>()
    m.set(wt, (m.get(wt) ?? 0) + 1); weights.set(id, m)
  }
  let mq = supabase.from(meetTable).select('id').eq('season_id', season).or(`team1_school_id.eq.${schoolId},team2_school_id.eq.${schoolId}`)
  if (g === 'M') mq = mq.eq('gender', 'M')
  const [{ data: meets }, { data: tours }] = await Promise.all([mq, supabase.from(tTable).select('id').eq('season', seasonLabel)])
  const meetIds = (meets ?? []).map(m => m.id as string)
  const tourIds = new Set((tours ?? []).map(t => t.id as string))
  const [{ data: dual }, { data: tb }] = await Promise.all([
    meetIds.length
      ? supabase.from(boutTable).select('weight_class, wrestler_a_id, wrestler_b_id, school_a_id, school_b_id').in('dual_meet_id', meetIds).limit(5000)
      : Promise.resolve({ data: [] as { weight_class: number; wrestler_a_id: string | null; wrestler_b_id: string | null; school_a_id: number | null; school_b_id: number | null }[] }),
    supabase.from(tbTable).select('in_season_tournament_id, weight_class, wrestler1_id, wrestler2_id, wrestler1_school_id, wrestler2_school_id')
      .or(`wrestler1_school_id.eq.${schoolId},wrestler2_school_id.eq.${schoolId}`).limit(5000),
  ])
  for (const b of dual ?? []) {
    if (b.school_a_id === schoolId) add(b.wrestler_a_id, b.weight_class)
    if (b.school_b_id === schoolId) add(b.wrestler_b_id, b.weight_class)
  }
  for (const b of tb ?? []) {
    if (!tourIds.has(b.in_season_tournament_id as string)) continue
    // a tournament's own weight (Powerade's 114) counts as its NJ class
    if (b.wrestler1_school_id === schoolId) add(b.wrestler1_id, njWeight(b.weight_class, g) ?? b.weight_class)
    if (b.wrestler2_school_id === schoolId) add(b.wrestler2_id, njWeight(b.weight_class, g) ?? b.weight_class)
  }
  // the preseason roster (Kyle 2026-11-28): wrestlers on the school's Track roster for the season, confirmed in the
  // Roster Import, who wrestled varsity the season before. Until they wrestle this season, at Track's weight (or
  // last season's). Everyone else on Track's roster stays stored, not shown, until their first varsity match.
  // Server key: the roster tables are service-role only. Before the migration the table isn't there: nothing added.
  const { data: pre } = await createSupabaseAdmin().from(g === 'F' ? 'girls_season_rosters' : 'boys_season_rosters')
    .select('wrestler_id, weight, last_weight').eq('season_id', season).eq('school_id', schoolId).eq('status', 'confirmed').eq('varsity_last', true)
    .not('wrestler_id', 'is', null).limit(500)
  const preWeight = new Map<string, number>()
  for (const r of pre ?? []) if (r.wrestler_id && !weights.has(r.wrestler_id)) preWeight.set(r.wrestler_id, r.weight ?? r.last_weight ?? 0)
  // schoolless returners counted on this team for now (Kyle 2026-12-07), at last season's weight
  for (const x of (await countedSchoolless(createSupabaseAdmin(), g, season, [schoolId])).get(schoolId) ?? []) if (!weights.has(x.wrestlerId) && !preWeight.has(x.wrestlerId) && x.weight) preWeight.set(x.wrestlerId, x.weight)
  // no confirmed Track roster this season (Kyle 2026-12-07: "if a school didn't have a roster in the roster import, i
  // thought we just rolled over last year's roster" — Moorestown's Track page was empty): last season's roster rolled
  // over, as the lineups and team rankings use it (src/lib/rolledRoster.ts: its non-seniors, the grade import, the
  // transfers) — the ones who wrestled varsity last season (a rating then), at last season's weight
  if (!(pre ?? []).length) {
    const admin = createSupabaseAdmin()
    const { count: confirmed } = await admin.from(g === 'F' ? 'girls_season_rosters' : 'boys_season_rosters').select('id', { count: 'exact', head: true }).eq('season_id', season).eq('school_id', schoolId).eq('status', 'confirmed')
    const rolled = confirmed ? null : (await seasonRosters(g, season, [schoolId], admin)).get(schoolId)
    if (rolled?.source === 'rolled over' && rolled.wrestlers.size) {
      const prevLabel = `${season - 2}-${String(season - 1).slice(2)}`
      const { data: hs } = await admin.from('wrestler_hammer_scores').select('wrestler_id, weight_class').eq('season', prevLabel).eq('gender', g).in('wrestler_id', [...rolled.wrestlers])
      for (const h of hs ?? []) { const wt = Number(h.weight_class); if (h.wrestler_id && wt && !weights.has(h.wrestler_id)) preWeight.set(h.wrestler_id, wt) }
    }
  }
  for (const [id, wt] of preWeight) weights.set(id, new Map([[wt, 1]]))
  const have = new Set(postseason.map(w => w.wrestler_id))
  const extra = [...weights.keys()].filter(id => !have.has(id))
  if (!extra.length) return postseason
  const { data: people } = await supabase.from('wrestlers').select('id, first_name, last_name, gender').in('id', extra)
  // the shared "Unknown" profiles stand in for opponents the source didn't name: not roster wrestlers
  const more: WrestlerRow[] = (people ?? [])
    .filter(p => p.gender === g && p.first_name !== 'Unknown' && !isPlaceholderName(`${p.first_name ?? ''} ${p.last_name ?? ''}`))
    .map(p => ({
      wrestler_id: p.id as string,
      wrestler_name: `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim(),
      primary_weight: [...weights.get(p.id as string)!].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0],
      districts_placement: null, districts_short: null, regions_placement: null, regions_short: null, state_placement: null,
    }))
  return [...postseason, ...more].sort((a, b) => a.primary_weight - b.primary_weight)
}

import { redirect } from 'next/navigation'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getWorkingSeason } from '@/lib/season-context'
import { HubShell } from '../dashboards/HubShell'
import { TournamentHubHeader } from './TournamentHubHeader'
import { TournamentHubClient } from './TournamentHubClient'
import { RatingScalePanel } from './RatingScalePanel'
import { TeamPostseasonSteps } from './TeamPostseasonSteps'
import { HistoryTab } from './HistoryTab'
import { JamboreesSection } from './JamboreesSection'
import { HubTabs, HUB_TABS, STEPS, StepTabs, type HubTab } from './HubTabs'
import { TournamentDayWorkspace } from '../dashboards/tools/TournamentDayWorkspace'
import { easternDate } from '@/lib/challenge'
import { MemorialsClient } from '../memorials/MemorialsClient'
import { DistrictsSection } from '../districts/DistrictsSection'
import { RegionsSection } from '../region-seeds/RegionsSection'
import { TeamPostseasonSection } from '../team-playoffs/TeamPostseasonSection'
import { StatesSection } from '../states-hub/StatesSection'
import { PlayoffHistoryClient } from '../playoff-history/PlayoffHistoryClient'
import { genderOfSide, type AdminSide } from '@/lib/admin-side'

export const dynamic = 'force-dynamic'

// Five tabs (Kyle 2026-11-26): In-season tournaments · Team postseason · District · Region · State — the separate
// postseason hubs live here now (their old URLs forward). ?tab=…&history=1 shows past seasons.
// Older links: ?tab=history (the old History tab) → In-season, History.
export default async function TournamentHubPage({ params, searchParams }: { params: Promise<{ side: string }>; searchParams: Promise<{ tab?: string; history?: string; step?: string }> }) {
  const { side } = await params
  const sp = await searchParams
  const tab: HubTab = HUB_TABS.some(t => t.id === sp.tab) ? (sp.tab as HubTab) : 'inseason'
  const history = sp.history === '1' || sp.tab === 'history'
  const supabase = await createSupabaseServer()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/admin/login')

  const steps = STEPS[tab]
  const step = steps?.some(s => s.id === sp.step) ? sp.step! : steps?.[0]?.id ?? ''
  const tabs = <><HubTabs side={side} tab={tab} history={history} />{!history && <StepTabs side={side} tab={tab} step={step} />}</>
  // Seed / Results (Kyle 2026-12-03): in-season — the week's tournaments to seed (a week back to a week ahead) and the
  // last two weeks' to load results; each opens its tournament page. Postseason: the same steps come with that build.
  if (!history && (step === 'seed' || step === 'results')) {
    const t = easternDate(), shift = (n: number) => { const d = new Date(t + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
    if (tab === 'inseason') return <>{tabs}<TournamentDayWorkspace mode={step} range={step === 'seed' ? { from: shift(-7), to: shift(7) } : { from: shift(-14), to: t }} /></>
    // team postseason (Kyle 2026-12-03): seeds set per bracket; results come in through the Dual Result Import
    if (tab === 'team') return <>{tabs}<TeamPostseasonSteps side={side} step={step} /></>
    return <>{tabs}<div className="p-6 text-sm text-slate-500">{step === 'seed' ? 'Seeding' : 'Results'} for {tab} tournaments use the same bracket PDF and results CSV steps as in-season; they open here when the postseason is set up.</div></>
  }
  if (tab === 'jamborees') return side === 'girls' ? <>{tabs}<JamboreesSection /></> : redirect(`/admin/${side}/tournament-hub`)
  if (tab === 'memorials') return <>{tabs}<div className="p-4 max-w-5xl"><p className="mb-3 text-sm text-slate-500">Who each memorial tournament honors: a write-up and a photo, kept for every season of the tournament. Review each, edit, then Go live to put it on the tournament page. Amber = my draft, not checked yet.</p><MemorialsClient gender={side === 'girls' ? 'F' : 'M'} /></div></>
  if (tab === 'rating') return <>{tabs}<RatingScalePanel key={side} full /></>
  if (tab === 'team') return <>{tabs}<TeamPostseasonSection params={params} /></>
  if (history && tab !== 'inseason') return <>{tabs}<div className="p-4"><PlayoffHistoryClient /></div></>
  if (tab === 'district') return <>{tabs}<DistrictsSection params={params} /></>
  if (tab === 'region') return <>{tabs}<RegionsSection params={params} /></>
  if (tab === 'state') return <>{tabs}<StatesSection params={params} /></>
  return <>{tabs}<InSeasonSection side={side} history={history} /></>
}

async function InSeasonSection({ side, history }: { side: string; history: boolean }) {
  const db = createSupabaseAdmin()

  // Season in progress per gender — the same season the tournament importers write to
  const [boysSeason, girlsSeason, registryRes] = await Promise.all([
    getWorkingSeason('M'),
    getWorkingSeason('F'),
    db.from('tournament_registry').select('season, gender, imported, in_season_tournament_id'),
  ])

  const registry = registryRes.data ?? []
  const seasonM  = boysSeason.label
  const seasonF  = girlsSeason.label

  function countFor(season: string, gender: 'M' | 'F') {
    const rows = registry.filter(r =>
      r.season === season && (r.gender === gender || r.gender === 'both')
    )
    const total    = rows.length
    const imported = rows.filter(r => r.imported || !!r.in_season_tournament_id).length
    return { total, imported }
  }

  const M = countFor(seasonM, 'M')
  const F = countFor(seasonF, 'F')

  const seasonLabel = seasonM === seasonF ? seasonM : `${seasonM} / ${seasonF}`

  return (
    <HubShell
      header={
        <TournamentHubHeader
          seasonLabel={seasonLabel}
          totalM={M.total}      importedM={M.imported}
          totalF={F.total}      importedF={F.imported}
        />
      }
    >
      {/* the rating scale (Kyle 2026-12-03): on Set up, above the list */}
      {!history && <RatingScalePanel key={side} />}
      {history ? <HistoryTab key={side} gender={genderOfSide(side as AdminSide)} /> : <TournamentHubClient seasonM={seasonM} seasonF={seasonF} />}
    </HubShell>
  )
}

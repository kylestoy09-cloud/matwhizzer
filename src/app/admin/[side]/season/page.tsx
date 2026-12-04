import { redirect } from 'next/navigation'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { SeasonDashboard } from './SeasonDashboard'
import { seasonDualCounts } from '@/lib/expectedDuals'
import { easternDate } from '@/lib/challenge'
import type { GenderSeasonData } from './SeasonHeader'
import { boysProgramSchoolIds, girlsProgramSchoolIds } from '@/lib/genderPrograms'

export const dynamic = 'force-dynamic'

type CountsRow = { tournament_id: string; bout_count: number; participant_count: number }


export default async function SeasonPage() {
  const userSb = await createSupabaseServer()
  const { data: { user } } = await userSb.auth.getUser()
  if (!user) redirect('/admin/login')

  const db    = createSupabaseAdmin()
  const today = new Date().toISOString().slice(0, 10)

  // ── Round 1: live season IDs ───────────────────────────────────────────────
  const { data: sgsRows } = await db
    .from('season_gender_state')
    .select('season_id, gender')
    .eq('is_public_default', true)
    .in('gender', ['M', 'F'])

  const seasonIdM = sgsRows?.find(r => r.gender === 'M')?.season_id ?? null
  const seasonIdF = sgsRows?.find(r => r.gender === 'F')?.season_id ?? null
  const allSeasonIds = [...new Set([seasonIdM, seasonIdF].filter(Boolean))] as number[]

  // Schools = each gender's NJ programs for its live season (src/lib/genderPrograms.ts)
  const [boysIds, girlsIds] = await Promise.all([
    boysProgramSchoolIds(db, seasonIdM),
    girlsProgramSchoolIds(db, seasonIdF),
  ])

  // ── Round 2: season labels + counts (all server-side, no row cap) ──────────
  const [
    { data: seasonRows },
    { count: wrestlerCountM },
    { count: wrestlerCountF },
    dualsM,
    dualsF,
  ] = await Promise.all([
    db.from('seasons').select('id, year_label').in('id', allSeasonIds.length ? allSeasonIds : [0]),
    db.from('wrestlers').select('*', { count: 'exact', head: true }).eq('gender', 'M').eq('is_oos', false),
    db.from('wrestlers').select('*', { count: 'exact', head: true }).eq('gender', 'F').eq('is_oos', false),
    // duals expected from the pushed schedule + those wrestled (src/lib/expectedDuals.ts, Kyle 2026-12-04)
    seasonIdM ? seasonDualCounts(db, 'M', seasonIdM, easternDate()) : null,
    seasonIdF ? seasonDualCounts(db, 'F', seasonIdF, easternDate()) : null,
  ])

  const findLabel = (id: number | null) =>
    (seasonRows as { id: number; year_label: string }[] | null)?.find(r => r.id === id)?.year_label ?? ''
  const seasonLabelM = findLabel(seasonIdM)
  const seasonLabelF = findLabel(seasonIdF)

  // ── Round 3: tournament rows by season label ───────────────────────────────
  const [{ data: tournsM_raw }, { data: tournsF_raw }] = await Promise.all([
    seasonLabelM
      ? db.from('in_season_tournaments').select('id').eq('season', seasonLabelM)
      : Promise.resolve({ data: [] as { id: string }[] }),
    seasonLabelF
      ? db.from('in_season_tournaments_girls').select('id').eq('season', seasonLabelF)
      : Promise.resolve({ data: [] as { id: string }[] }),
  ])

  const tourneyIdsM = (tournsM_raw ?? []).map(t => t.id)
  const tourneyIdsF = (tournsF_raw ?? []).map(t => t.id)

  // ── Round 4: tournament bout counts via RPC (avoids 1000-row cap) ─────────
  const [countsM_res, countsF_res] = await Promise.all([
    tourneyIdsM.length > 0
      ? db.rpc('tournament_hub_counts', { p_tournament_ids: tourneyIdsM, p_gender: 'M' })
      : Promise.resolve({ data: [] as CountsRow[] }),
    tourneyIdsF.length > 0
      ? db.rpc('tournament_hub_counts', { p_tournament_ids: tourneyIdsF, p_gender: 'F' })
      : Promise.resolve({ data: [] as CountsRow[] }),
  ])

  const completedM = ((countsM_res.data ?? []) as CountsRow[]).filter(r => r.bout_count > 0)
  const completedF = ((countsF_res.data ?? []) as CountsRow[]).filter(r => r.bout_count > 0)

  // Upcoming tournaments: not completed AND start_date > today
  // We only have IDs from the tournament tables; get start_dates for "today" and "upcoming" counts
  // These are small sets, so no cap concern
  const completedSetM = new Set(completedM.map(r => r.tournament_id))
  const completedSetF = new Set(completedF.map(r => r.tournament_id))

  const [{ data: tournDatesM_raw }, { data: tournDatesF_raw }] = await Promise.all([
    tourneyIdsM.length > 0
      ? db.from('in_season_tournaments').select('id, start_date').in('id', tourneyIdsM)
      : Promise.resolve({ data: [] as { id: string; start_date: string | null }[] }),
    tourneyIdsF.length > 0
      ? db.from('in_season_tournaments_girls').select('id, start_date').in('id', tourneyIdsF)
      : Promise.resolve({ data: [] as { id: string; start_date: string | null }[] }),
  ])

  const tournDatesM = (tournDatesM_raw ?? []) as { id: string; start_date: string | null }[]
  const tournDatesF = (tournDatesF_raw ?? []) as { id: string; start_date: string | null }[]

  const tournTotalM   = tourneyIdsM.length
  const tournTotalF   = tourneyIdsF.length
  const tournDoneM    = completedSetM.size
  const tournDoneF    = completedSetF.size
  const tournTodayM   = tournDatesM.filter(t => t.start_date === today).length
  const tournTodayF   = tournDatesF.filter(t => t.start_date === today).length
  const tournUpcomingM = tournDatesM.filter(t => !completedSetM.has(t.id) && (t.start_date ?? '') > today).length
  const tournUpcomingF = tournDatesF.filter(t => !completedSetF.has(t.id) && (t.start_date ?? '') > today).length

  const dataM: GenderSeasonData = {
    schoolCount: boysIds.length,
    wrestlerCount: wrestlerCountM ?? 0,
    completed: [
      { label: 'Duals',       done: dualsM?.done ?? 0, total: dualsM?.total ?? 0 },
      { label: 'Tournaments', done: tournDoneM,         total: tournTotalM         },
    ],
    today: [
      { label: 'Duals',       done: dualsM?.todayDone ?? 0, total: dualsM?.today ?? 0 },
      { label: 'Tournaments', done: tournTodayM,        total: tournTotalM         },
    ],
    upcoming: [
      { label: 'Duals',       done: dualsM?.upcoming ?? 0, total: dualsM?.total ?? 0 },
      { label: 'Tournaments', done: tournUpcomingM,      total: tournTotalM        },
    ],
  }

  const dataF: GenderSeasonData = {
    schoolCount: girlsIds.length,
    wrestlerCount: wrestlerCountF ?? 0,
    completed: [
      { label: 'Duals',       done: dualsF?.done ?? 0, total: dualsF?.total ?? 0 },
      { label: 'Tournaments', done: tournDoneF,         total: tournTotalF         },
    ],
    today: [
      { label: 'Duals',       done: dualsF?.todayDone ?? 0, total: dualsF?.today ?? 0 },
      { label: 'Tournaments', done: tournTodayF,        total: tournTotalF         },
    ],
    upcoming: [
      { label: 'Duals',       done: dualsF?.upcoming ?? 0, total: dualsF?.total ?? 0 },
      { label: 'Tournaments', done: tournUpcomingF,      total: tournTotalF        },
    ],
  }

  return (
    <SeasonDashboard
      seasonLabel={seasonLabelM || seasonLabelF || 'Current Season'}
      dataM={dataM}
      dataF={dataF}
    />
  )
}

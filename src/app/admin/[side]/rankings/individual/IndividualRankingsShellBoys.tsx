'use client'

// Kyle 2026-12-05: the old individual rankings are stripped down to District Pre-Seeds (the rankings workbench and the
// upsets review were never used; Whiz Rank ranks). Also a Rankings Hub tab.
import { DistrictPreseedClientBoys } from '../../district-preseed/DistrictPreseedClientBoys'

export function IndividualRankingsShellBoys({ currentSeason }: { currentSeason: string }) {
  return <DistrictPreseedClientBoys season={currentSeason} />
}
